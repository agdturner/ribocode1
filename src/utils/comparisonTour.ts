import { Camera } from 'molstar/lib/mol-canvas3d/camera';
import { calculateTransformBoundingSphere } from 'molstar/lib/mol-gl/renderable/util';
import { Sphere3D } from 'molstar/lib/mol-math/geometry';
import { Mat4, Vec3 } from 'molstar/lib/mol-math/linear-algebra';
import { ValueCell } from 'molstar/lib/mol-util/value-cell';
import type { PluginUIContext } from 'molstar/lib/mol-plugin-ui/context';
import type { Representation } from 'molstar/lib/mol-repr/representation';
import { extractMovieResidueAtoms, fitSelectedMovieResidues, interpolateMovieTransform } from './comparisonMovieFit';
import { orbitSnapshot, type OrbitAxis } from './comparisonMovie';
import { buildFlyAxis, flyAxisLabel, flyAxisPoint, flySnapshot, MIN_ELONGATION, type FlyAxis } from './comparisonFlyPath';
import type { ChainSelection } from '../hooks/useChainSelections';
import type { InspectionVisit } from './movieInspectionItinerary';

/** A motion made at a tour stop: a full orbit, or a flight along the long axis of its selected residues. */
export type TourMotion = OrbitAxis | 'fly';
/** Motions run in this order at each stop. */
export const TOUR_MOTIONS: TourMotion[] = ['horizontal', 'vertical', 'fly'];
export const TOUR_STOP_SECONDS = [24, 48, 96];
export const DEFAULT_TOUR_STOP_SECONDS = 48;
/** A stop with no motions realigns, zooms in, pauses briefly and zooms out. */
export const TOUR_PAUSE_SECONDS = 8;
/** Time to return to the initial alignment and full-extent view after the last stop. */
export const TOUR_RESTORE_SECONDS = 4;
export const TOUR_INSPECTION_SECONDS = 8;
export const TOUR_INSPECTION_ORBIT_SECONDS = 4;

export interface TourStopPlan {
    motions: TourMotion[];
    seconds: number;
}

/** Validates per-stop plans from a saved session, replacing unknown motions and durations with defaults. */
export function restoreTourStopPlans(value: unknown): TourStopPlan[] {
    if (!Array.isArray(value)) return [];
    return value.map(entry => {
        const motions = Array.isArray(entry?.motions) ? TOUR_MOTIONS.filter(motion => entry.motions.includes(motion)) : [...TOUR_MOTIONS];
        const seconds = TOUR_STOP_SECONDS.includes(entry?.seconds) ? entry.seconds : DEFAULT_TOUR_STOP_SECONDS;
        return { motions, seconds };
    });
}

export function tourStopSeconds(plan: TourStopPlan): number {
    return plan.motions.length ? plan.seconds : TOUR_PAUSE_SECONDS;
}

export function tourSeconds(plans: TourStopPlan[]): number {
    return plans.reduce((total, plan) => total + tourStopSeconds(plan), TOUR_RESTORE_SECONDS);
}

export interface TourSelection {
    chainId: string;
    residueIds: string[];
}

export interface TourStopInput {
    reference: TourSelection;
    moving: TourSelection;
}

export interface MovieInspectionPlan {
    enabled: boolean;
    residues: [string[], string[]];
    orbits: OrbitAxis[];
}

export function movieInspectionKey(index: number, referenceRef: string | null, movingRef: string | null, referenceChain: string, movingChain: string): string {
    return JSON.stringify([index, referenceRef, movingRef, referenceChain, movingChain]);
}

export function selectedTourStops(reference: ChainSelection[], moving: ChainSelection[]): TourStopInput[] {
    const stops: TourStopInput[] = [];
    for (let i = 0; i < Math.max(reference.length, moving.length); i++) {
        const left = reference[i];
        const right = moving[i];
        if (!left?.chainId && !right?.chainId) continue;
        if (!left?.chainId || !right?.chainId || !left.residueIds?.length || !right.residueIds?.length) {
            throw new Error(`Select ${i + 1} needs a chain and selected residues in both datasets.`);
        }
        stops.push({
            reference: { chainId: left.chainId, residueIds: [...left.residueIds] },
            moving: { chainId: right.chainId, residueIds: [...right.residueIds] },
        });
    }
    if (!stops.length) throw new Error('Select corresponding chains and residues in both datasets.');
    return stops;
}

interface TourStop {
    label: [string, string];
    transforms: [Mat4, Mat4];
    focus: [Camera.Snapshot, Camera.Snapshot];
    tracks: [FlyAxis, FlyAxis];
    flyStart: [Camera.Snapshot, Camera.Snapshot];
    /** Set when a selection has no clear long axis, so it cannot be flown along. */
    flyFallback?: string;
    report: string;
    inspections?: Array<{
        visit: number;
        fraction: number;
        focus: [Camera.Snapshot | undefined, Camera.Snapshot | undefined];
        label: [string, string];
        orbits?: OrbitAxis[];
    }>;
}

interface SavedRepresentation {
    repr: Representation.Any;
    transform: Mat4;
    viewer: PluginUIContext;
}

export interface PreparedTour {
    stops: TourStop[];
    full: [Camera.Snapshot, Camera.Snapshot];
    representations: SavedRepresentation[];
    original: [Camera.Snapshot, Camera.Snapshot];
    manualReset: [boolean, boolean];
}

function structureEntry(viewer: PluginUIContext, ref: string) {
    const entry = viewer.managers.structure.hierarchy.current.structures.find(s => s.cell.transform.ref === ref);
    if (!entry?.cell.obj) throw new Error('A movie dataset is no longer available.');
    return entry;
}

function focusSnapshot(viewer: PluginUIContext, points: Vec3[], initial: Camera.Snapshot): Camera.Snapshot {
    if (!viewer.canvas3d || !points.length) throw new Error('Cannot focus an empty movie selection.');
    const center = Vec3.zero();
    points.forEach(point => Vec3.add(center, center, point));
    Vec3.scale(center, center, 1 / points.length);
    const radius = Math.max(12, ...points.map(point => Vec3.distance(center, point) + 8));
    return Camera.copySnapshot(Camera.createDefaultSnapshot(), {
        ...initial, ...viewer.canvas3d.camera.getFocus(center, radius, initial.up,
            Vec3.sub(Vec3(), initial.target, initial.position), initial),
    });
}

export function prepareTourInspection(
    viewers: [PluginUIContext, PluginUIContext], refs: [[string, string], [string, string]],
    tour: PreparedTour, stopIndex: number, input: TourStopInput, visit: InspectionVisit, visitIndex: number, orbits: OrbitAxis[] = [],
): void {
    const stop = tour.stops[stopIndex];
    if (!stop) throw new Error('Choose a movie stop for inspection.');
    if (stop.flyFallback) throw new Error(`This stop cannot fly along its axis: ${stop.flyFallback}.`);
    const selections = [input.reference, input.moving];
    const residueIds = [visit.reference, visit.moving];
    const positions = viewers.map((viewer, i) => {
        if (!residueIds[i]) return [];
        const entry = structureEntry(viewer, refs[i][i]);
        const structure = entry.transform?.cell.obj?.data ?? entry.cell.obj!.data;
        const atoms = extractMovieResidueAtoms(structure, selections[i].chainId, [residueIds[i]!]).atoms;
        return atoms.map(atom => i === 1 ? Vec3.transformMat4(Vec3(), atom.position, stop.transforms[i]) : atom.position);
    });
    if (!positions.flat().length) throw new Error('An inspection visit needs at least one residue.');
    const midpoint = positions.flat().reduce((sum, point) => Vec3.add(sum, sum, point), Vec3.zero());
    Vec3.scale(midpoint, midpoint, 1 / positions.flat().length);
    const track = stop.tracks[0];
    const axis = Vec3.sub(Vec3(), track.end, track.start);
    const fraction = Math.max(0, Math.min(1, Vec3.dot(Vec3.sub(Vec3(), midpoint, track.start), axis) / Vec3.squaredMagnitude(axis)));
    (stop.inspections ??= []).push({
        visit: visitIndex, fraction, orbits,
        focus: viewers.map((viewer, i) => positions[i].length ? focusSnapshot(viewer, positions[i], stop.flyStart[i]) : undefined) as [Camera.Snapshot | undefined, Camera.Snapshot | undefined],
        label: [
            visit.reference ? `${input.reference.chainId} ${visit.reference}` : 'No matched AlignedTo residue',
            visit.moving ? `${input.moving.chainId} ${visit.moving}` : 'No matched Aligned residue',
        ],
    });
}

export function prepareComparisonTour(
    viewers: [PluginUIContext, PluginUIContext],
    refs: [[string, string], [string, string]],
    inputs: TourStopInput[],
    initialCameras?: [Camera.Snapshot, Camera.Snapshot],
): PreparedTour {
    if (!inputs.length) throw new Error('Include at least one movie stop.');
    const original = initialCameras ?? viewers.map(viewer => {
        if (!viewer.canvas3d) throw new Error('A movie viewer is unavailable.');
        return viewer.canvas3d.camera.getSnapshot();
    }) as [Camera.Snapshot, Camera.Snapshot];
    const full = viewers.map((viewer, i) => {
        const canvas = viewer.canvas3d!;
        const sphere = canvas.boundingSphere;
        if (!Number.isFinite(sphere.radius) || sphere.radius <= 0) throw new Error('Cannot determine a full-extent view.');
        const snapshot = canvas.camera.getFocus(sphere.center, sphere.radius + 10);
        return Camera.copySnapshot(Camera.createDefaultSnapshot(), { ...original[i], ...snapshot });
    }) as [Camera.Snapshot, Camera.Snapshot];
    const representations: SavedRepresentation[] = [];
    for (let i = 0; i < 2; i++) {
        const entry = structureEntry(viewers[i], refs[i][1]);
        for (const component of entry.components) for (const rep of component.representations) {
            const repr = rep.cell.obj?.data.repr;
            if (repr) representations.push({ repr, transform: Mat4.clone(repr.state.transform), viewer: viewers[i] });
        }
        if (!representations.some(rep => rep.viewer === viewers[i])) {
            throw new Error(`The Aligned dataset has no structure representations in viewer ${i + 1}.`);
        }
    }
    const stops = inputs.map((input, stopIndex): TourStop => {
        const transforms: Mat4[] = [];
        const focus: Camera.Snapshot[] = [];
        const tracks: FlyAxis[] = [];
        const flyStart: Camera.Snapshot[] = [];
        const reports: string[] = [];
        for (let i = 0; i < 2; i++) {
            const referenceEntry = structureEntry(viewers[i], refs[i][0]);
            const movingEntry = structureEntry(viewers[i], refs[i][1]);
            const reference = referenceEntry.transform?.cell.obj?.data ?? referenceEntry.cell.obj!.data;
            const moving = movingEntry.transform?.cell.obj?.data ?? movingEntry.cell.obj!.data;
            try {
                const refAtoms = extractMovieResidueAtoms(reference, input.reference.chainId, input.reference.residueIds);
                const movAtoms = extractMovieResidueAtoms(moving, input.moving.chainId, input.moving.residueIds);
                const fit = fitSelectedMovieResidues(refAtoms.atoms, movAtoms.atoms);
                transforms.push(fit.transform);
                const targetAtoms = i === 0 ? refAtoms.atoms.map(atom => atom.position)
                    : movAtoms.atoms.map(atom => Vec3.transformMat4(Vec3(), atom.position, fit.transform));
                focus.push(focusSnapshot(viewers[i], targetAtoms, full[i]));
                const view = focus[i];
                const hintView = Vec3.normalize(Vec3(), Vec3.sub(Vec3(), view.target, view.position));
                // Both viewers fit one track through the superposed selections, oriented by the AlignedTo
                // residue order, so they fly the same way even when residue numbering or order differs.
                // Each viewer labels the track with its own residues; the Aligned viewer borrows the AlignedTo view.
                const sets = [
                    { atoms: refAtoms.atoms, chainId: input.reference.chainId },
                    { atoms: movAtoms.atoms, chainId: input.moving.chainId, transform: (point: Vec3) => Vec3.transformMat4(Vec3(), point, fit.transform) },
                ];
                const track = i === 0
                    ? buildFlyAxis(sets, { hintView, hintUp: view.up })
                    : buildFlyAxis(sets, { labelSet: 1, view: tracks[0].view, hintView, hintUp: tracks[0].up });
                tracks.push(track);
                flyStart.push(Camera.copySnapshot(Camera.createDefaultSnapshot(), {
                    ...view, ...viewers[i].canvas3d!.camera.getFocus(track.start, track.radius, track.up, track.view, view),
                }));
                if (i === 0) reports.push(`${fit.matchedAtoms} ordered atom pairs (${fit.referenceAtoms} / ${fit.movingAtoms} selected), RMSD ${fit.rmsd.toFixed(2)} Å; positional matching does not establish biological correspondence${fit.referenceAtoms !== fit.movingAtoms ? '; excess atoms excluded' : ''}${refAtoms.unknownInsertion || movAtoms.unknownInsertion ? '; insertion codes unknown' : ''}`);
            } catch (error) {
                throw new Error(`Stop ${stopIndex + 1} (${input.reference.chainId} / ${input.moving.chainId}): ${error instanceof Error ? error.message : String(error)}`);
            }
        }
        return {
            label: [`${input.reference.chainId} (${input.reference.residueIds.length} residues)`, `${input.moving.chainId} (${input.moving.residueIds.length} residues)`],
            transforms: transforms as [Mat4, Mat4], focus: focus as [Camera.Snapshot, Camera.Snapshot],
            tracks: tracks as [FlyAxis, FlyAxis], flyStart: flyStart as [Camera.Snapshot, Camera.Snapshot],
            flyFallback: Math.min(tracks[0].elongation, tracks[1].elongation) < MIN_ELONGATION
                ? `no clear long axis (elongation ${Math.min(tracks[0].elongation, tracks[1].elongation).toFixed(2)})`
                : undefined,
            report: reports.join('; '),
        };
    });
    for (let i = 0; i < 2; i++) {
        const canvas = viewers[i].canvas3d!;
        const sphere = canvas.boundingSphere;
        const radius = Math.max(sphere.radius, ...stops.map(stop => {
            const movedCenter = Vec3.transformMat4(Vec3(), sphere.center, stop.transforms[i]);
            return Vec3.distance(sphere.center, movedCenter) + sphere.radius;
        })) + 10;
        full[i] = Camera.copySnapshot(Camera.createDefaultSnapshot(), {
            ...full[i], ...canvas.camera.getFocus(sphere.center, radius, full[i].up, undefined, full[i]),
            radiusMax: Math.max(full[i].radiusMax, radius),
        });
        for (const stop of stops) {
            stop.focus[i].radiusMax = Math.max(stop.focus[i].radiusMax, radius);
            stop.flyStart[i].radiusMax = Math.max(stop.flyStart[i].radiusMax, radius);
        }
    }
    return {
        stops, full, representations, original,
        manualReset: [viewers[0].canvas3d!.props.camera.manualReset, viewers[1].canvas3d!.props.camera.manualReset],
    };
}

function lerpSnapshot(a: Camera.Snapshot, b: Camera.Snapshot, t: number): Camera.Snapshot {
    return {
        ...a,
        position: Vec3.lerp(Vec3(), a.position, b.position, t),
        target: Vec3.lerp(Vec3(), a.target, b.target, t),
        up: Vec3.normalize(Vec3(), Vec3.lerp(Vec3(), a.up, b.up, t)),
        radius: a.radius + (b.radius - a.radius) * t,
        radiusMax: a.radiusMax + (b.radiusMax - a.radiusMax) * t,
    };
}

const ease = (t: number) => t * t * (3 - 2 * t);

/**
 * Mol* computes culling bounds for a representation transform without its model matrix,
 * so moved geometry can be culled at its original position. Recompute them from the draw transforms.
 */
export function syncRenderBounds(repr: Pick<Representation.Any, 'renderObjects'>): void {
    for (const object of repr.renderObjects) {
        const values = object.values as Partial<{
            aTransform: ValueCell<Float32Array>;
            boundingSphere: ValueCell<Sphere3D>;
            instanceCount: ValueCell<number>;
            invariantBoundingSphere: ValueCell<Sphere3D>;
        }>;
        if (!values.aTransform || !values.boundingSphere || !values.instanceCount || !values.invariantBoundingSphere) continue;
        ValueCell.update(values.boundingSphere, calculateTransformBoundingSphere(values.invariantBoundingSphere.ref.value,
            values.aTransform.ref.value, values.instanceCount.ref.value, 0));
    }
}

/** Fractions of the three motion units spent flying out, turning at the far end, and flying back. */
const OUTBOUND = 1.25 / 3;
const TURN = 0.5 / 3;

/** Camera and track fraction while flying out along the axis, orbiting 180° at the end, and flying back. */
function flyCamera(start: Camera.Snapshot, track: FlyAxis, phase: number): { camera: Camera.Snapshot; fraction: number; leg: 'out' | 'turn' | 'back' } {
    if (phase < OUTBOUND) {
        const fraction = ease(phase / OUTBOUND);
        return { camera: flySnapshot(start, flyAxisPoint(track, fraction)), fraction, leg: 'out' };
    }
    const atEnd = flySnapshot(start, track.end);
    if (phase < OUTBOUND + TURN) {
        return { camera: orbitSnapshot(atEnd, 'horizontal', ease((phase - OUTBOUND) / TURN) / 2), fraction: 1, leg: 'turn' };
    }
    const fraction = 1 - ease(Math.min(1, (phase - OUTBOUND - TURN) / (1 - OUTBOUND - TURN)));
    return { camera: flySnapshot(orbitSnapshot(atEnd, 'horizontal', 0.5), flyAxisPoint(track, fraction)), fraction, leg: 'back' };
}

type SegmentKind = 'realign' | 'zoom-in' | 'move' | TourMotion | 'pause' | 'zoom-out' | 'restore' | 'inspect-in' | 'inspect' | 'inspect-horizontal' | 'inspect-vertical' | 'inspect-out';

interface TourSegment {
    kind: SegmentKind;
    /** Index of the stop, or -1 for the final restore. */
    stop: number;
    start: number;
    end: number;
    flyFrom?: number;
    flyTo?: number;
    visit?: number;
}

export interface TourTimeline {
    segments: TourSegment[];
    seconds: number;
    /** Motions actually run at each stop, after allowing for selections that cannot be flown along. */
    motions: TourMotion[][];
    /** Explains any change to a stop's chosen motions. */
    notes: (string | undefined)[];
}

/** Segment lengths in units: realign, zoom in, each motion (with a move between differently framed motions), zoom out. */
const SEGMENT_UNITS: Record<SegmentKind, number> = {
    realign: 1, 'zoom-in': 1, move: 1, horizontal: 3, vertical: 3, fly: 3, pause: 1, 'zoom-out': 1, restore: 1,
    'inspect-in': 1, inspect: 1, 'inspect-horizontal': 1, 'inspect-vertical': 1, 'inspect-out': 1,
};

export function buildTourTimeline(tour: Pick<PreparedTour, 'stops'>, plans: TourStopPlan[]): TourTimeline {
    if (plans.length !== tour.stops.length) throw new Error('Each movie stop needs motion settings.');
    const segments: TourSegment[] = [];
    const motions: TourMotion[][] = [];
    const notes: (string | undefined)[] = [];
    let time = 0;
    tour.stops.forEach((stop, index) => {
        const plan = plans[index];
        let chosen = TOUR_MOTIONS.filter(motion => plan.motions.includes(motion));
        let note: string | undefined;
        if (chosen.includes('fly') && stop.flyFallback) {
            chosen = chosen.filter(motion => motion !== 'fly');
            note = chosen.length ? `${stop.flyFallback}, so fly along axis is skipped`
                : `${stop.flyFallback}, so this stop orbits instead`;
            if (!chosen.length) chosen = ['horizontal', 'vertical'];
        }
        motions.push(chosen);
        notes.push(note);
        const kinds: SegmentKind[] = ['realign', 'zoom-in'];
        if (!chosen.length) kinds.push('pause');
        chosen.forEach((motion, i) => {
            if (i > 0 && (motion === 'fly') !== (chosen[i - 1] === 'fly')) kinds.push('move');
            kinds.push(motion);
        });
        kinds.push('zoom-out');
        const seconds = tourStopSeconds(plan);
        const unit = seconds / kinds.reduce((total, kind) => total + SEGMENT_UNITS[kind], 0);
        for (const kind of kinds) {
            const duration = SEGMENT_UNITS[kind] * unit;
            if (kind === 'fly' && stop.inspections?.length) {
                let previous = 0;
                for (const inspection of [...stop.inspections].sort((a, b) => a.fraction - b.fraction || a.visit - b.visit)) {
                    let low = 0, high = 1;
                    for (let n = 0; n < 30; n++) {
                        const mid = (low + high) / 2;
                        if (ease(mid) < inspection.fraction) low = mid; else high = mid;
                    }
                    const at = ((low + high) / 2) * OUTBOUND;
                    if (at > previous) segments.push({ kind, stop: index, start: time, end: time + duration * (at - previous), flyFrom: previous, flyTo: at });
                    time += duration * (at - previous);
                    const parts: Array<[SegmentKind, number]> = [
                        ['inspect-in', 2], ['inspect', 4],
                        ...(inspection.orbits ?? []).map((axis): [SegmentKind, number] => [`inspect-${axis}`, TOUR_INSPECTION_ORBIT_SECONDS]),
                        ['inspect-out', 2],
                    ];
                    for (const [part, length] of parts) {
                        segments.push({ kind: part, stop: index, visit: inspection.visit, start: time, end: time + length, flyFrom: at });
                        time += length;
                    }
                    previous = at;
                }
                segments.push({ kind, stop: index, start: time, end: time + duration * (1 - previous), flyFrom: previous, flyTo: 1 });
                time += duration * (1 - previous);
            } else {
                segments.push({ kind, stop: index, start: time, end: time + duration });
                time += duration;
            }
        }
    });
    segments.push({ kind: 'restore', stop: -1, start: time, end: time + TOUR_RESTORE_SECONDS });
    return { segments, seconds: time + TOUR_RESTORE_SECONDS, motions, notes };
}

/** Camera where a motion starts and ends: orbits return to the focus view; flights start and end at the track. */
function motionStart(stop: TourStop, motion: SegmentKind | undefined, i: number): Camera.Snapshot {
    return motion === 'fly' ? stop.flyStart[i] : stop.focus[i];
}

function motionEnd(stop: TourStop, motion: SegmentKind | undefined, i: number): Camera.Snapshot {
    return motion === 'fly' ? flyCamera(stop.flyStart[i], stop.tracks[i], 1).camera : stop.focus[i];
}

const STAGE_LABELS: Partial<Record<SegmentKind, string>> = {
    realign: 'Realigning', 'zoom-in': 'Zooming in', move: 'Moving', horizontal: 'Orbiting horizontally',
    vertical: 'Orbiting vertically', pause: 'Paused', 'zoom-out': 'Zooming out',
    'inspect-in': 'Zooming to inspection', inspect: 'Inspecting', 'inspect-out': 'Leaving inspection',
    'inspect-horizontal': 'Inspecting horizontally', 'inspect-vertical': 'Inspecting vertically',
};

export function tourInspectionVisit(timeline: TourTimeline, phase: number): { stop: number; visit: number } | undefined {
    const time = Math.max(0, Math.min(1, phase)) * timeline.seconds;
    const segment = timeline.segments.find(entry => time < entry.end);
    return segment && segment.kind.startsWith('inspect')
        ? { stop: segment.stop, visit: segment.visit! } : undefined;
}

export function tourInspectionFrame(timeline: TourTimeline, phase: number): boolean {
    return tourInspectionVisit(timeline, phase) !== undefined;
}

/** Moves both viewers to a point in the tour; returns the status label for each viewer. */
export function applyComparisonTour(viewers: [PluginUIContext, PluginUIContext], tour: PreparedTour, timeline: TourTimeline, phase: number): [string, string] {
    viewers.forEach(viewer => {
        if (viewer.canvas3d && !viewer.canvas3d.props.camera.manualReset) {
            viewer.canvas3d.setProps({ camera: { manualReset: true } });
        }
    });
    const time = Math.max(0, Math.min(1, phase)) * timeline.seconds;
    const segmentIndex = Math.max(0, timeline.segments.findIndex(segment => time < segment.end));
    const segment = time >= timeline.seconds ? timeline.segments[timeline.segments.length - 1] : timeline.segments[segmentIndex];
    const progress = Math.max(0, Math.min(1, (time - segment.start) / (segment.end - segment.start)));
    const stopIndex = segment.stop < 0 ? tour.stops.length - 1 : segment.stop;
    const stop = tour.stops[stopIndex];
    const previous = stopIndex ? tour.stops[stopIndex - 1].transforms : [Mat4.identity(), Mat4.identity()];
    const transforms = viewers.map((_, i) => {
        if (segment.kind === 'restore') return interpolateMovieTransform(stop.transforms[i], Mat4.identity(), ease(progress));
        if (segment.kind === 'realign') return interpolateMovieTransform(previous[i], stop.transforms[i], ease(progress));
        return stop.transforms[i];
    });
    for (const saved of tour.representations) {
        const index = saved.viewer === viewers[0] ? 0 : 1;
        saved.repr.setState({ transform: Mat4.mul(Mat4(), transforms[index], saved.transform) });
        syncRenderBounds(saved.repr);
        saved.viewer.canvas3d?.update(saved.repr, true);
    }
    const motions = segment.stop < 0 ? [] : timeline.motions[segment.stop];
    const flyLabels: [string, string] = [stop.label[0], stop.label[1]];
    let leg = '';
    viewers.forEach((viewer, i) => {
        let camera = tour.full[i];
        switch (segment.kind) {
            case 'zoom-in': camera = lerpSnapshot(tour.full[i], motionStart(stop, motions[0], i), ease(progress)); break;
            case 'pause': camera = stop.focus[i]; break;
            case 'horizontal':
            case 'vertical': camera = orbitSnapshot(stop.focus[i], segment.kind, ease(progress)); break;
            case 'move': {
                const next = timeline.segments[timeline.segments.indexOf(segment) + 1].kind;
                const before = timeline.segments[timeline.segments.indexOf(segment) - 1].kind;
                camera = lerpSnapshot(motionEnd(stop, before, i), motionStart(stop, next, i), ease(progress));
                break;
            }
            case 'fly': {
                const sample = flyCamera(stop.flyStart[i], stop.tracks[i],
                    (segment.flyFrom ?? 0) + progress * ((segment.flyTo ?? 1) - (segment.flyFrom ?? 0)));
                camera = sample.camera;
                flyLabels[i] = flyAxisLabel(stop.tracks[i], sample.fraction);
                leg = sample.leg;
                break;
            }
            case 'inspect-in':
            case 'inspect':
            case 'inspect-horizontal':
            case 'inspect-vertical':
            case 'inspect-out': {
                const inspection = stop.inspections?.find(entry => entry.visit === segment.visit);
                if (!inspection) throw new Error('Movie inspection is unavailable.');
                const trackView = flyCamera(stop.flyStart[i], stop.tracks[i], segment.flyFrom!).camera;
                const closeUp = inspection.focus[i] ?? trackView;
                camera = segment.kind === 'inspect-horizontal' || segment.kind === 'inspect-vertical'
                    ? inspection.focus[i] ? orbitSnapshot(closeUp, segment.kind === 'inspect-horizontal' ? 'horizontal' : 'vertical', ease(progress)) : trackView
                    : segment.kind === 'inspect' ? closeUp
                    : segment.kind === 'inspect-in' ? lerpSnapshot(trackView, closeUp, ease(progress))
                        : lerpSnapshot(closeUp, trackView, ease(progress));
                break;
            }
            case 'zoom-out': camera = lerpSnapshot(motionEnd(stop, motions[motions.length - 1], i), tour.full[i], ease(progress)); break;
        }
        viewer.canvas3d?.camera.setState(camera, 0);
        viewer.canvas3d?.requestDraw();
    });
    if (segment.kind === 'restore') return ['Full extent', 'Restoring alignment'];
    if (segment.kind === 'fly') {
        if (leg === 'turn') return [flyLabels[0], `Turning: ${flyLabels[1]}`];
        return [flyLabels[0], `Tracking: ${flyLabels[1]}${leg === 'back' ? ' (return)' : ''}`];
    }
    if (segment.kind.startsWith('inspect')) {
        const inspection = stop.inspections?.find(entry => entry.visit === segment.visit);
        if (!inspection) throw new Error('Movie inspection is unavailable.');
        return [inspection.label[0], `${STAGE_LABELS[segment.kind]}: ${inspection.label[1]}`];
    }
    return [stop.label[0], `${STAGE_LABELS[segment.kind]}: ${stop.label[1]}`];
}

export function restoreComparisonTour(viewers: [PluginUIContext, PluginUIContext], tour: PreparedTour): void {
    const errors: string[] = [];
    for (const saved of tour.representations) {
        try {
            saved.repr.setState({ transform: saved.transform });
            saved.viewer.canvas3d?.update(saved.repr, true);
        } catch (error) {
            errors.push(error instanceof Error ? error.message : String(error));
        }
    }
    viewers.forEach((viewer, i) => {
        try {
            const snapshot = tour.original[i];
            viewer.canvas3d?.commit(true);
            viewer.canvas3d?.camera.setState({
                ...snapshot,
                radiusMax: Math.max(snapshot.radiusMax, snapshot.radius),
            }, 0);
        } catch (error) {
            errors.push(error instanceof Error ? error.message : String(error));
        }
        try {
            viewer.canvas3d?.setProps({ camera: { manualReset: tour.manualReset[i] } });
            viewer.canvas3d?.requestDraw();
        } catch (error) {
            errors.push(error instanceof Error ? error.message : String(error));
        }
    });
    if (errors.length) throw new Error(errors.join('; '));
}
