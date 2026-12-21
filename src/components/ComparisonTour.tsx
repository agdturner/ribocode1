import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { PluginUIContext } from 'molstar/lib/mol-plugin-ui/context';
import { download } from 'molstar/lib/mol-util/download';
import type { ChainSelection } from '../hooks/useChainSelections';
import { nextFrame, renderComparisonMovie } from '../utils/comparisonMovie';
import { isMovieFrameRate, isMovieResolution, MOVIE_FRAME_RATES, MOVIE_RESOLUTIONS, type MovieExportSettings } from '../utils/comparisonMovieSettings';
import {
    applyComparisonTour, buildTourTimeline, DEFAULT_TOUR_STOP_SECONDS, prepareComparisonTour, prepareTourInspection, restoreComparisonTour, selectedTourStops,
    TOUR_INSPECTION_SECONDS, TOUR_INSPECTION_ORBIT_SECONDS, TOUR_MOTIONS, TOUR_PAUSE_SECONDS, TOUR_STOP_SECONDS, tourInspectionVisit, tourSeconds, movieInspectionKey, type MovieInspectionPlan, type TourMotion, type TourStopInput, type TourStopPlan,
} from '../utils/comparisonTour';
import { MovieInspection } from '../utils/comparisonTourInspection';
import { getResidueInfo } from '../utils/residue';
import { buildInspectionItinerary } from '../utils/movieInspectionItinerary';
import MovieResidueSelector from './MovieResidueSelector';
import MovieInteractionShield from './MovieInteractionShield';

const MOTION_LABELS: Record<TourMotion, string> = { horizontal: 'Orbit horizontal', vertical: 'Orbit vertical', fly: 'Fly along axis' };
const SPEED_LABELS: Record<number, string> = { 24: 'fast', 48: 'normal', 96: 'long' };
const defaultPlan = (): TourStopPlan => ({ motions: [...TOUR_MOTIONS], seconds: DEFAULT_TOUR_STOP_SECONDS });
interface Props {
    viewerA: PluginUIContext | null;
    viewerB: PluginUIContext | null;
    refs: [[string | null, string | null], [string | null, string | null]];
    datasetNames: [string, string];
    reference: ChainSelection[];
    moving: ChainSelection[];
    /** Per-stop motions and durations, kept by the caller so they persist while the panel is closed. */
    plans: TourStopPlan[];
    onPlansChange: (plans: TourStopPlan[]) => void;
    inspectionPlans: Record<string, MovieInspectionPlan>;
    onInspectionPlansChange: React.Dispatch<React.SetStateAction<Record<string, MovieInspectionPlan>>>;
    exportSettings: MovieExportSettings;
    onExportSettingsChange: (settings: MovieExportSettings) => void;
    disabled?: boolean;
    onRunningChange: (running: boolean) => void;
    onPauseChange?: (paused: boolean) => void;
}

export default function ComparisonTour({ viewerA, viewerB, refs, datasetNames, reference, moving, plans, onPlansChange, inspectionPlans, onInspectionPlansChange, exportSettings, onExportSettingsChange, disabled = false, onRunningChange, onPauseChange }: Props) {
    const [busy, setBusy] = useState(false);
    const [status, setStatus] = useState('');
    const [error, setError] = useState('');
    const [reports, setReports] = useState<string[]>([]);
    const [operation, setOperation] = useState<'preview' | 'export' | null>(null);
    const [paused, setPaused] = useState(false);
    const [interactionReady, setInteractionReady] = useState(false);
    const [resuming, setResuming] = useState(false);
    const [cancelling, setCancelling] = useState(false);
    const controller = useRef<AbortController | null>(null);
    const preview = useRef({ paused: false, elapsed: 0, startedAt: 0 });
    const wakePreview = useRef<(() => void) | null>(null);
    useEffect(() => () => {
        controller.current?.abort();
        wakePreview.current?.();
    }, []);
    useEffect(() => {
        setReports([]);
    }, [refs[0][0], refs[0][1], refs[1][0], refs[1][1], reference, moving]);
    const selection = useMemo((): { stops: TourStopInput[]; error: string } => {
        try {
            return { stops: selectedTourStops(reference, moving), error: '' };
        } catch (err) {
            return { stops: [], error: err instanceof Error ? err.message : String(err) };
        }
    }, [reference, moving]);
    const { stops, error: selectionError } = selection;
    const stopPlans = stops.map((_, index) => plans[index] ?? defaultPlan());
    const inspectionKeys = stops.map((stop, index) => movieInspectionKey(index, refs[0][0], refs[1][1], stop.reference.chainId, stop.moving.chainId));
    const inspections = inspectionKeys.map(key => inspectionPlans[key] ?? { enabled: false, residues: [[], []] as [string[], string[]], orbits: [] });
    const inspectionData = useMemo(() => stops.map((stop, index) => {
        if (!inspections[index].enabled) return undefined;
        try {
            const structures = [viewerA, viewerB].map((viewer, side) => {
                const ref = side === 0 ? refs[0][0] : refs[1][1];
                const structure = viewer?.managers.structure.hierarchy.current.structures.find(entry => entry.cell.transform.ref === ref);
                const data = structure?.transform?.cell.obj?.data ?? structure?.cell.obj?.data;
                if (!data) throw new Error('The movie dataset is unavailable.');
                return data;
            });
            const labels = [getResidueInfo(structures[0], stop.reference.chainId).residueLabels,
                getResidueInfo(structures[1], stop.moving.chainId).residueLabels];
            for (const [side, chosen] of inspections[index].residues.entries()) {
                const available = side === 0 ? stop.reference.residueIds : stop.moving.residueIds;
                if (chosen.some(id => !available.includes(id) || !labels[side].has(id))) {
                    return { labels, itinerary: undefined, error: 'A previously chosen inspection residue is no longer in the tour selection. Clear or update the inspection selection.' };
                }
            }
            const itinerary = buildInspectionItinerary(structures[0], structures[1], stop.reference.chainId, stop.moving.chainId,
                ...inspections[index].residues);
            return { labels, itinerary, error: '' };
        } catch (err) {
            return { labels: undefined, itinerary: undefined, error: err instanceof Error ? err.message : String(err) };
        }
    }), [stops, inspectionPlans, viewerA, viewerB, refs[0][0], refs[1][1]]);
    const totalSeconds = tourSeconds(stopPlans) + inspectionData.reduce((sum, data, index) => sum + (data?.itinerary?.visits.length ?? 0)
        * (TOUR_INSPECTION_SECONDS + inspections[index].orbits.length * TOUR_INSPECTION_ORBIT_SECONDS), 0);
    const updateInspection = (index: number, change: Partial<MovieInspectionPlan>) => {
        const key = inspectionKeys[index];
        onInspectionPlansChange(previous => ({ ...previous, [key]: { ...inspections[index], ...change } }));
    };
    const updatePlan = (index: number, change: Partial<TourStopPlan>) => {
        const next = plans.length > stopPlans.length ? [...plans] : [...stopPlans];
        next[index] = { ...stopPlans[index], ...change };
        onPlansChange(next);
    };
    const toggleMotion = (index: number, motion: TourMotion, checked: boolean) => updatePlan(index, {
        motions: checked ? [...stopPlans[index].motions, motion] : stopPlans[index].motions.filter(m => m !== motion),
    });

    function togglePause() {
        const clock = preview.current;
        clock.paused = !clock.paused;
        if (!clock.paused) {
            setInteractionReady(false);
            onPauseChange?.(false);
            wakePreview.current?.();
        }
        setPaused(clock.paused);
    }

    function cancel() {
        controller.current?.abort();
        wakePreview.current?.();
        setCancelling(true);
        setStatus(operation === 'export' ? 'Cancelling export...' : 'Stopping preview...');
    }

    async function run(exportMovie: boolean) {
        if (disabled || !viewerA?.canvas3d || !viewerB?.canvas3d || controller.current) return;
        if (refs.some(pair => pair.some(ref => !ref))) {
            setError('Both datasets must be loaded in both viewers.');
            return;
        }
        if ([viewerA, viewerB].some(viewer => viewer.canvas3d?.camera.transition.inTransition || viewer.managers.animation.isAnimating)) {
            setError('Wait for camera transitions to finish and stop other Mol* animations.');
            return;
        }
        const viewers: [PluginUIContext, PluginUIContext] = [viewerA, viewerB];
        const initialCameras: [ReturnType<typeof viewerA.canvas3d.camera.getSnapshot>, ReturnType<typeof viewerB.canvas3d.camera.getSnapshot>] = [
            viewerA.canvas3d.camera.getSnapshot(), viewerB.canvas3d.camera.getSnapshot(),
        ];
        const structureRefs: [[string, string], [string, string]] = [
            [refs[0][0]!, refs[0][1]!], [refs[1][0]!, refs[1][1]!],
        ];
        const abort = new AbortController();
        controller.current = abort;
        preview.current = { paused: false, elapsed: 0, startedAt: 0 };
        setPaused(false);
        setCancelling(false);
        setOperation(exportMovie ? 'export' : 'preview');
        setBusy(true);
        setError('');
        setReports([]);
        setStatus('Preparing local alignments...');
        onRunningChange(true);
        let tour: ReturnType<typeof prepareComparisonTour> | undefined;
        let activeInspection: { stop: number; visit: number; detail: MovieInspection } | undefined;
        try {
            await nextFrame();
            await nextFrame();
            if (abort.signal.aborted) throw new DOMException('Movie cancelled.', 'AbortError');
            tour = prepareComparisonTour(viewers, structureRefs, stops, initialCameras);
            const prepared = tour;
            for (const [index, plan] of inspections.entries()) {
                if (!plan.enabled) continue;
                const stop = stops[index];
                if (!stopPlans[index].motions.includes('fly')) throw new Error(`Stop ${index + 1}: enable Fly along axis for the inspection visit.`);
                const data = inspectionData[index];
                if (!data?.itinerary) throw new Error(`Stop ${index + 1}: ${data?.error || 'inspection itinerary is unavailable.'}`);
                if (!data.itinerary.visits.length) throw new Error(`Stop ${index + 1}: select at least one inspection residue.`);
                data.itinerary.visits.forEach((visit, visitIndex) =>
                    prepareTourInspection(viewers, structureRefs, prepared, index, stop, visit, visitIndex, plan.orbits));
            }
            const timeline = buildTourTimeline(prepared, stopPlans);
            const seconds = timeline.seconds;
            setReports(tour.stops.map((stop, index) => `${stop.label[0]} / ${stop.label[1]}: ${stop.report}${timeline.notes[index] ? `; ${timeline.notes[index]}` : ''}`));
            const apply = async (phase: number) => {
                const next = tourInspectionVisit(timeline, phase);
                if (activeInspection && (!next || next.stop !== activeInspection.stop || next.visit !== activeInspection.visit)) {
                    await activeInspection.detail.dispose();
                    activeInspection = undefined;
                }
                if (abort.signal.aborted) throw new DOMException('Movie cancelled.', 'AbortError');
                if (next && !activeInspection) {
                    const stop = stops[next.stop];
                    const visit = inspectionData[next.stop]?.itinerary?.visits[next.visit];
                    if (!visit) throw new Error(`Stop ${next.stop + 1}: inspection visit is unavailable.`);
                    const detail = new MovieInspection();
                    activeInspection = { ...next, detail };
                    if (visit.reference) await detail.add(viewerA, structureRefs[0][0], stop.reference.chainId, visit.reference, false);
                    if (abort.signal.aborted) throw new DOMException('Movie cancelled.', 'AbortError');
                    if (visit.moving) await detail.add(viewerB, structureRefs[1][1], stop.moving.chainId, visit.moving, true);
                    if (abort.signal.aborted) throw new DOMException('Movie cancelled.', 'AbortError');
                    detail.setVisible(true, prepared.stops[next.stop].transforms[1]);
                }
                const labels = applyComparisonTour(viewers, prepared, timeline, phase);
                return labels;
            };
            if (exportMovie) {
                const blob = await renderComparisonMovie(viewers, seconds, abort.signal,
                    (done, total) => setStatus(`Rendering frame ${done} of ${total}...`), datasetNames, apply, exportSettings);
                if (!abort.signal.aborted) {
                    download(blob, 'ribocode-residue-tour.mp4');
                    setStatus('Movie rendered. Your download should start shortly.');
                } else {
                    setStatus('Export cancelled.');
                }
            } else {
                setStatus('Playing residue tour...');
                const clock = preview.current;
                clock.startedAt = performance.now();
                while (!abort.signal.aborted && clock.elapsed < seconds * 1000) {
                    if (clock.paused) {
                        const plannedCameras = viewers.map(viewer => viewer.canvas3d!.camera.getSnapshot());
                        setInteractionReady(true);
                        onPauseChange?.(true);
                        await new Promise<void>(resolve => { wakePreview.current = resolve; });
                        wakePreview.current = null;
                        setInteractionReady(false);
                        onPauseChange?.(false);
                        if (abort.signal.aborted) break;
                        setResuming(true);
                        const changed = viewers.some((viewer, i) => {
                            const current = viewer.canvas3d!.camera.getSnapshot();
                            const planned = plannedCameras[i];
                            return (['position', 'target', 'up'] as const).some(key =>
                                current[key].some((value, index) => Math.abs(value - planned[key][index]) > 1e-6))
                                || Math.abs(current.radius - planned.radius) > 1e-6;
                        });
                        if (changed) {
                            await nextFrame();
                            if (abort.signal.aborted) break;
                            viewers.forEach((viewer, i) => viewer.canvas3d!.camera.setState(plannedCameras[i], 750));
                            await new Promise<void>(resolve => {
                                const finish = () => { clearTimeout(timer); abort.signal.removeEventListener('abort', finish); resolve(); };
                                const timer = setTimeout(finish, 750);
                                abort.signal.addEventListener('abort', finish, { once: true });
                            });
                        }
                        setResuming(false);
                        clock.startedAt = performance.now() - clock.elapsed;
                        continue;
                    }
                    await nextFrame();
                    if (abort.signal.aborted || clock.paused) continue;
                    const now = performance.now();
                    const elapsed = Math.max(0, now - clock.startedAt);
                    const missedInspection = timeline.segments.find(segment => segment.kind === 'inspect-in'
                        && clock.elapsed <= segment.start * 1000 && elapsed >= (timeline.segments.find(entry =>
                            entry.kind === 'inspect-out' && entry.stop === segment.stop && entry.visit === segment.visit)?.end ?? segment.end) * 1000);
                    if (missedInspection) {
                        clock.elapsed = missedInspection.start * 1000;
                        clock.startedAt = now - clock.elapsed;
                    } else {
                        clock.elapsed = elapsed;
                    }
                    const beforeApply = performance.now();
                    const labels = await apply(Math.min(clock.elapsed / (seconds * 1000), 1));
                    if (abort.signal.aborted) break;
                    if (!clock.paused) clock.startedAt += performance.now() - beforeApply;
                    setStatus(`Tour: ${labels[0]} / ${labels[1]}`);
                }
                setStatus(abort.signal.aborted ? 'Preview stopped.' : 'Residue tour preview complete.');
            }
        } catch (err) {
            if (err instanceof DOMException && err.name === 'AbortError') setStatus(exportMovie ? 'Export cancelled.' : 'Preview stopped.');
            else {
                console.error('Residue tour failed:', err);
                setError(err instanceof Error ? err.message : 'Residue tour failed.');
                setStatus('');
            }
        } finally {
            if (activeInspection) {
                try {
                    await activeInspection.detail.dispose();
                } catch (restoreError) {
                    console.error('Failed to remove movie inspection detail:', restoreError);
                    setError(`Failed to remove movie inspection detail: ${restoreError instanceof Error ? restoreError.message : String(restoreError)}`);
                    setStatus('');
                }
            }
            try {
                if (tour) restoreComparisonTour(viewers, tour);
            } catch (restoreError) {
                console.error('Failed to restore residue tour state:', restoreError);
                setError(`Failed to restore movie state: ${restoreError instanceof Error ? restoreError.message : String(restoreError)}`);
                setStatus('');
            } finally {
                controller.current = null;
                wakePreview.current = null;
                setOperation(null);
                setPaused(false);
                setInteractionReady(false);
                setResuming(false);
                onPauseChange?.(false);
                setCancelling(false);
                setBusy(false);
                onRunningChange(false);
            }
        }
    }

    return <section aria-label="Tour selected">
        <h3>Tour selected</h3>
        {disabled && <p role="status">Wait for sequence comparison highlights to finish updating before starting the movie.</p>}
        <p>Visits the currently selected residues in corresponding selection slots, in order. Each stop realigns the Aligned dataset, zooms in, runs the ticked motions (orbit horizontal, orbit vertical, then fly along axis) and zooms out; a stop with no motions ticked pauses for {TOUR_PAUSE_SECONDS} seconds. Movement changes the alignment, not molecular shape. Atoms are paired by order as in Align Residues, not by biological correspondence.</p>
        {selectionError ? <p role="status">{selectionError}</p> : <ol aria-label="Movie stops">{stops.map((stop, index) => {
            const plan = stopPlans[index];
            const name = `Stop ${index + 1}`;
            return <li key={index}>
                {stop.reference.chainId} ({stop.reference.residueIds.length} residues) / {stop.moving.chainId} ({stop.moving.residueIds.length} residues){' '}
                {TOUR_MOTIONS.map(motion => <label key={motion} title={`${MOTION_LABELS[motion]} at this stop.`}>
                    <input type="checkbox" aria-label={`${name}: ${MOTION_LABELS[motion]}`} checked={plan.motions.includes(motion)} disabled={busy}
                        onChange={event => toggleMotion(index, motion, event.target.checked)} /> {MOTION_LABELS[motion]}{' '}
                </label>)}
                <label title={plan.motions.length ? 'Time spent at this stop.' : `Stops with no motions pause for ${TOUR_PAUSE_SECONDS} seconds.`}>Duration{' '}
                    <select aria-label={`${name} duration (seconds)`} value={plan.seconds} disabled={busy || !plan.motions.length}
                        onChange={event => updatePlan(index, { seconds: Number(event.target.value) })}>
                        {TOUR_STOP_SECONDS.map(value => <option key={value} value={value}>{value} ({SPEED_LABELS[value]})</option>)}
                    </select>
                </label>
            </li>;
        })}</ol>}
        {!selectionError && stops.length > 0 && <fieldset disabled={busy}>
            <legend>Inspection visits (prototype)</legend>
            <p>Choose residues to visit individually. Corresponding selected residues are visited together when reliable correspondence is available; unmatched residues are visited separately. Each visit adds {TOUR_INSPECTION_SECONDS} seconds, plus {TOUR_INSPECTION_ORBIT_SECONDS} seconds per orbit, and requires Fly along axis. These settings are not saved and do not change the normal Inspect controls.</p>
            {stops.map((stop, index) => {
                const plan = inspections[index];
                const name = `Stop ${index + 1}`;
                return <div key={inspectionKeys[index]}>
                    <label><input type="checkbox" aria-label={`${name}: Visit selected residues during flight`} checked={plan.enabled}
                        onChange={event => updateInspection(index, { enabled: event.target.checked })} /> {name}: {stop.reference.chainId} / {stop.moving.chainId} - visit residues during flight</label>{' '}
                    {plan.enabled && <>
                        {(['horizontal', 'vertical'] as const).map(axis => <label key={axis}>
                            <input type="checkbox" aria-label={`${name}: Inspection orbit ${axis}`} checked={plan.orbits.includes(axis)}
                                onChange={event => updateInspection(index, { orbits: event.target.checked
                                    ? [...plan.orbits, axis].sort((a, b) => a === b ? 0 : a === 'horizontal' ? -1 : 1)
                                    : plan.orbits.filter(value => value !== axis) })} /> Inspection orbit {axis}{' '}
                        </label>)}
                        {inspectionData[index]?.error && <p role="alert">{name}: {inspectionData[index]?.error}</p>}
                        {inspectionData[index]?.labels && (['AlignedTo', 'Aligned'] as const).map((label, side) => {
                            const available = new Set(side === 0 ? stop.reference.residueIds : stop.moving.residueIds);
                            const labels = new Map([...inspectionData[index]!.labels![side]].filter(([id]) => available.has(id)));
                            return <MovieResidueSelector key={label} id={`movie-inspection-${index}-${side}`}
                                label={`${name}: ${label} inspection residues`} labels={labels} selected={plan.residues[side]}
                                onChange={ids => {
                                    const residues: [string[], string[]] = [...plan.residues];
                                    residues[side] = ids;
                                    updateInspection(index, { residues });
                                }} />;
                        })}
                        {inspectionData[index]?.itinerary && <>
                            <p>{inspectionData[index]?.itinerary?.method}</p>
                            <ul aria-label={`${name} inspection itinerary`}>
                                {inspectionData[index]!.itinerary!.visits.map((visit, visitIndex) => <li key={visitIndex}>
                                    {visit.reference ? `${stop.reference.chainId} ${visit.reference}` : 'No AlignedTo residue'} /{' '}
                                    {visit.moving ? `${stop.moving.chainId} ${visit.moving}` : 'No Aligned residue'}
                                    {visit.reference && visit.moving ? ' (corresponding)' : ' (unmatched)'}
                                </li>)}
                            </ul>
                            <p>This list shows the selected visits, not their order. The movie orders visits by position along the outbound flight.</p>
                        </>}
                    </>}
                </div>;
            })}
        </fieldset>}
        {!selectionError && stops.length > 0 && <p>{inspectionData.some(data => data?.error)
            ? 'Total duration unavailable until inspection selections are corrected.'
            : `Total duration: ${totalSeconds} seconds, including ${tourSeconds([])} seconds to restore the initial view.`}</p>}
        <fieldset disabled={busy}>
            <legend>MP4 export settings</legend>
            <label>Export resolution{' '}
                <select value={exportSettings.resolution} onChange={event => {
                    const resolution = event.target.value;
                    if (isMovieResolution(resolution)) onExportSettingsChange({ ...exportSettings, resolution });
                    else setError('Unsupported movie export resolution.');
                }}>
                    {Object.entries(MOVIE_RESOLUTIONS).map(([key, preset]) => <option key={key} value={key}>{preset.label} ({preset.width} × {preset.height})</option>)}
                </select>
            </label>{' '}
            <label>Frame rate{' '}
                <select value={exportSettings.fps} onChange={event => {
                    const fps = Number(event.target.value);
                    if (isMovieFrameRate(fps)) onExportSettingsChange({ ...exportSettings, fps });
                    else setError('Unsupported movie export frame rate.');
                }}>
                    {MOVIE_FRAME_RATES.map(fps => <option key={fps} value={fps}>{fps} fps ({fps === 12 ? 'faster export' : 'smoother motion'})</option>)}
                </select>
            </label>
            <p>Export only; preview and stop durations are unchanged. High renders 4 times as many pixels and Very high 9 times as many as Standard. 24 fps renders twice as many frames as 12 fps. Higher settings take longer and use more memory, especially for long tours.</p>
        </fieldset>
        <button type="button" disabled={disabled || busy || !stops.length || !viewerA || !viewerB} onClick={() => void run(false)}>Preview residue tour</button>{' '}
        <button type="button" disabled={disabled || busy || !stops.length || !viewerA || !viewerB} onClick={() => void run(true)}>Export residue tour MP4</button>
        {reports.length > 0 && <ul aria-label="Residue tour alignment reports">{reports.map((report, index) => <li key={index}>{report}</li>)}</ul>}
        {status && <p role="status">{status}</p>}
        {error && <p role="alert">{error}</p>}
        {busy && <div style={{ position: 'fixed', inset: 0, zIndex: 10000, pointerEvents: 'none' }}>
            <MovieInteractionShield interactive={interactionReady && !cancelling} />
            <div data-movie-transport style={{ position: 'absolute', top: 8, left: '50%', width: 'min(90vw, 600px)', transform: 'translateX(-50%)', background: 'white', padding: 8, pointerEvents: 'auto' }}>
                {operation === 'preview' && <button type="button" disabled={cancelling || resuming} onClick={togglePause}>{paused ? 'Play' : 'Pause'}</button>}{' '}
                <button type="button" disabled={cancelling} onClick={cancel}>{operation === 'export' ? 'Cancel export' : 'Stop'}</button>{' '}
                <span role="status">{paused && !cancelling ? 'Paused. ' : ''}{status}</span>
            </div>
        </div>}
    </section>;
}
