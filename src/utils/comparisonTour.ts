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

export type TourOrbitAxis = OrbitAxis | 'both';
/** Orbit around each stop, or fly along the long axis of its selected residues. */
export type TourMotion = TourOrbitAxis | 'fly';

export interface TourSelection {
    chainId: string;
    residueIds: string[];
}

export interface TourStopInput {
    reference: TourSelection;
    moving: TourSelection;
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
    /** Set when a selection has no clear long axis, so fly mode orbits this stop instead. */
    flyFallback?: string;
    report: string;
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
                ? `no clear long axis (elongation ${Math.min(tracks[0].elongation, tracks[1].elongation).toFixed(2)}), so fly mode orbits this stop`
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

export function tourOrbitSnapshot(snapshot: Camera.Snapshot, axis: TourOrbitAxis, phase: number): Camera.Snapshot {
    if (axis !== 'both') return orbitSnapshot(snapshot, axis, phase);
    return phase <= 0.5
        ? orbitSnapshot(snapshot, 'horizontal', ease(phase * 2))
        : orbitSnapshot(snapshot, 'vertical', ease((phase - 0.5) * 2));
}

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

/**
 * Six units per stop: align, zoom in, three units of orbit or flight, zoom out;
 * then one unit to restore the alignment.
 */
export function applyComparisonTour(viewers: [PluginUIContext, PluginUIContext], tour: PreparedTour, motion: TourMotion, phase: number): [string, string] {
    viewers.forEach(viewer => {
        if (viewer.canvas3d && !viewer.canvas3d.props.camera.manualReset) {
            viewer.canvas3d.setProps({ camera: { manualReset: true } });
        }
    });
    const time = Math.max(0, Math.min(1, phase)) * (tour.stops.length * 6 + 1);
    const stopIndex = Math.min(Math.floor(time / 6), tour.stops.length - 1);
    const stop = tour.stops[stopIndex];
    const previous = stopIndex ? tour.stops[stopIndex - 1].transforms : [Mat4.identity(), Mat4.identity()];
    const local = time - stopIndex * 6;
    const transforms = viewers.map((_, i) => {
        if (time >= tour.stops.length * 6) return interpolateMovieTransform(stop.transforms[i], Mat4.identity(), ease(time - tour.stops.length * 6));
        if (local < 1) return interpolateMovieTransform(previous[i], stop.transforms[i], ease(local));
        return stop.transforms[i];
    });
    for (const saved of tour.representations) {
        const index = saved.viewer === viewers[0] ? 0 : 1;
        saved.repr.setState({ transform: Mat4.mul(Mat4(), transforms[index], saved.transform) });
        syncRenderBounds(saved.repr);
        saved.viewer.canvas3d?.update(saved.repr, true);
    }
    const fly = motion === 'fly' && !stop.flyFallback;
    const orbit: TourOrbitAxis = motion === 'fly' ? 'both' : motion;
    const flyLabels: [string, string] = [stop.label[0], stop.label[1]];
    let leg = '';
    viewers.forEach((viewer, i) => {
        let camera = tour.full[i];
        if (time < tour.stops.length * 6) {
            const near = fly ? stop.flyStart[i] : stop.focus[i];
            const far = fly ? flyCamera(stop.flyStart[i], stop.tracks[i], 1).camera : stop.focus[i];
            if (local >= 1 && local < 2) camera = lerpSnapshot(tour.full[i], near, ease(local - 1));
            else if (local >= 2 && local < 5) {
                if (fly) {
                    const sample = flyCamera(stop.flyStart[i], stop.tracks[i], (local - 2) / 3);
                    camera = sample.camera;
                    flyLabels[i] = flyAxisLabel(stop.tracks[i], sample.fraction);
                    leg = sample.leg;
                } else camera = tourOrbitSnapshot(stop.focus[i], orbit, (local - 2) / 3);
            } else if (local >= 5) camera = lerpSnapshot(far, tour.full[i], ease(local - 5));
        }
        viewer.canvas3d?.camera.setState(camera, 0);
        viewer.canvas3d?.requestDraw();
    });
    if (time >= tour.stops.length * 6) return ['Full extent', 'Restoring alignment'];
    if (fly && local >= 2 && local < 5) {
        if (leg === 'turn') return [flyLabels[0], `Turning: ${flyLabels[1]}`];
        return [flyLabels[0], `Tracking: ${flyLabels[1]}${leg === 'back' ? ' (return)' : ''}`];
    }
    const stage = local < 1 ? 'Realigning' : local < 2 ? 'Zooming in' : local < 5 ? 'Orbiting' : 'Zooming out';
    return [stop.label[0], `${stage}: ${stop.label[1]}`];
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
