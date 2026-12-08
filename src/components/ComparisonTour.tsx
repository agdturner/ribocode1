import React, { useEffect, useRef, useState } from 'react';
import type { PluginUIContext } from 'molstar/lib/mol-plugin-ui/context';
import { download } from 'molstar/lib/mol-util/download';
import type { ChainSelection } from '../hooks/useChainSelections';
import { nextFrame, renderComparisonMovie } from '../utils/comparisonMovie';
import { applyComparisonTour, prepareComparisonTour, restoreComparisonTour, selectedTourStops, type TourStopInput, type TourOrbitAxis } from '../utils/comparisonTour';

interface Props {
    viewerA: PluginUIContext | null;
    viewerB: PluginUIContext | null;
    refs: [[string | null, string | null], [string | null, string | null]];
    datasetNames: [string, string];
    reference: ChainSelection[];
    moving: ChainSelection[];
    disabled: boolean;
    onRunningChange: (running: boolean) => void;
}

export default function ComparisonTour({ viewerA, viewerB, refs, datasetNames, reference, moving, disabled, onRunningChange }: Props) {
    const [style, setStyle] = useState<'orbit' | 'fly'>('orbit');
    const [axis, setAxis] = useState<TourOrbitAxis>('both');
    const [seconds, setSeconds] = useState(48);
    const [busy, setBusy] = useState(false);
    const [status, setStatus] = useState('');
    const [error, setError] = useState('');
    const [reports, setReports] = useState<string[]>([]);
    const controller = useRef<AbortController | null>(null);
    useEffect(() => () => controller.current?.abort(), []);
    useEffect(() => {
        setReports([]);
    }, [refs[0][0], refs[0][1], refs[1][0], refs[1][1], reference, moving]);
    let stops: TourStopInput[] = [];
    let selectionError = '';
    try {
        stops = selectedTourStops(reference, moving);
    } catch (err) {
        selectionError = err instanceof Error ? err.message : String(err);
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
        setBusy(true);
        setError('');
        setReports([]);
        setStatus('Preparing local alignments...');
        onRunningChange(true);
        let tour: ReturnType<typeof prepareComparisonTour> | undefined;
        try {
            await nextFrame();
            await nextFrame();
            if (abort.signal.aborted) throw new DOMException('Movie cancelled.', 'AbortError');
            tour = prepareComparisonTour(viewers, structureRefs, stops, initialCameras);
            setReports(tour.stops.map(stop => `${stop.label[0]} / ${stop.label[1]}: ${stop.report}${style === 'fly' && stop.flyFallback ? `; ${stop.flyFallback}` : ''}`));
            const prepared = tour;
            const motion = style === 'fly' ? 'fly' : axis;
            const apply = (phase: number) => applyComparisonTour(viewers, prepared, motion, phase);
            if (exportMovie) {
                const blob = await renderComparisonMovie(viewers, tour.original, 'horizontal', seconds, abort.signal,
                    (done, total) => setStatus(`Rendering frame ${done} of ${total}...`), ['', ''], datasetNames, apply);
                if (!abort.signal.aborted) {
                    download(blob, 'ribocode-residue-tour.mp4');
                    setStatus('Movie rendered. Your download should start shortly.');
                }
            } else {
                setStatus('Playing residue tour...');
                const start = await nextFrame();
                let elapsed = 0;
                while (!abort.signal.aborted && elapsed < seconds * 1000) {
                    const time = await nextFrame();
                    elapsed = time - start;
                    const labels = apply(Math.min(elapsed / (seconds * 1000), 1));
                    setStatus(`Tour: ${labels[0]} / ${labels[1]}`);
                }
                setStatus(abort.signal.aborted ? 'Preview stopped.' : 'Residue tour preview complete.');
            }
        } catch (err) {
            if (err instanceof DOMException && err.name === 'AbortError') setStatus('Movie cancelled.');
            else {
                console.error('Residue tour failed:', err);
                setError(err instanceof Error ? err.message : 'Residue tour failed.');
                setStatus('');
            }
        } finally {
            try {
                if (tour) restoreComparisonTour(viewers, tour);
            } catch (restoreError) {
                console.error('Failed to restore residue tour state:', restoreError);
                setError(`Failed to restore movie state: ${restoreError instanceof Error ? restoreError.message : String(restoreError)}`);
                setStatus('');
            } finally {
                controller.current = null;
                setBusy(false);
                onRunningChange(false);
            }
        }
    }

    return <section aria-label="Residue tour">
        <h3>Residue tour (experimental)</h3>
        <p>Uses the currently selected residues in corresponding selection slots, in order. Each stop realigns the Aligned dataset. Movement changes the alignment, not molecular shape. Atoms are paired by order as in Align Residues, not by biological correspondence. Fly along axis tracks a straight line through the selected residues from the side, turns 180° at the far end and flies back; selections without a clear long axis orbit instead.</p>
        {selectionError ? <p role="status">{selectionError}</p> : <ol aria-label="Movie stops">{stops.map((stop, index) => <li key={index}>
            {stop.reference.chainId} ({stop.reference.residueIds.length} residues) / {stop.moving.chainId} ({stop.moving.residueIds.length} residues)
        </li>)}</ol>}
        <label>Tour style{' '}
            <select value={style} disabled={busy || disabled} onChange={event => setStyle(event.target.value as 'orbit' | 'fly')}>
                <option value="orbit">Orbit</option>
                <option value="fly">Fly along axis</option>
            </select>
        </label>{' '}
        <label>Tour orbit direction{' '}
            <select value={axis} disabled={busy || disabled || style === 'fly'} onChange={event => setAxis(event.target.value as TourOrbitAxis)}>
                <option value="both">Horizontal and vertical</option>
                <option value="horizontal">Horizontal</option>
                <option value="vertical">Vertical</option>
            </select>
        </label>{' '}
        <label>Tour duration (seconds){' '}
            <select value={seconds} disabled={busy} onChange={event => setSeconds(Number(event.target.value))}>
                <option value={24}>24 (fast)</option><option value={48}>48 (normal)</option><option value={96}>96 (long)</option>
            </select>
        </label>{' '}
        <button type="button" disabled={disabled || busy || !stops.length || !viewerA || !viewerB} onClick={() => void run(false)}>Preview residue tour</button>{' '}
        <button type="button" disabled={disabled || busy || !stops.length || !viewerA || !viewerB} onClick={() => void run(true)}>Export residue tour MP4</button>
        {reports.length > 0 && <ul aria-label="Residue tour alignment reports">{reports.map((report, index) => <li key={index}>{report}</li>)}</ul>}
        {status && <p role="status">{status}</p>}
        {error && <p role="alert">{error}</p>}
        {busy && <div style={{ position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(0,0,0,0.02)' }}>
            <div style={{ position: 'absolute', top: 8, left: '50%', width: 'min(90vw, 600px)', transform: 'translateX(-50%)', background: 'white', padding: 8 }}>
                <button type="button" onClick={() => controller.current?.abort()}>Stop</button>{' '}
                <span role="status">{status}</span>
            </div>
        </div>}
    </section>;
}
