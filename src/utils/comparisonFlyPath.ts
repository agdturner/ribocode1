import { Camera } from 'molstar/lib/mol-canvas3d/camera';
import { PrincipalAxes } from 'molstar/lib/mol-math/linear-algebra/matrix/principal-axes';
import { Vec3 } from 'molstar/lib/mol-math/linear-algebra';
import type { MovieFitAtom } from './comparisonMovieFit';

/** Protein Cα, then nucleic-acid phosphate or C4′; otherwise the residue centroid. */
const TRACE_ATOMS = ['CA', 'P', "C4'", 'C4*'];
/** Fraction of residues ignored at each end of the axis, so stray residues do not stretch the track. */
const TRIM = 0.05;
/** Below this ratio of the two largest spreads the selection has no clear long axis. */
export const MIN_ELONGATION = 1.2;
/** Smallest radius kept in view, and smallest depth slab kept unclipped, while tracking. */
const MIN_RADIUS = 20;
/** Margin added around the residues' distance from the axis. */
const MARGIN = 8;

export interface FlyAxis {
    start: Vec3;
    end: Vec3;
    /** Unit direction from the camera towards the axis on the outbound pass. */
    view: Vec3;
    /** Unit up vector, perpendicular to the axis so the axis runs across the screen. */
    up: Vec3;
    /** Radius of the region kept in view and of the depth slab. */
    radius: number;
    /** Ratio of the largest to the second-largest spread of the selected residues. */
    elongation: number;
    /** Residue labels with their fraction along the track, in increasing order. */
    stations: { fraction: number; label: string }[];
}

function traceResidues(atoms: MovieFitAtom[]) {
    const residues = new Map<string, MovieFitAtom[]>();
    for (const atom of atoms) {
        const list = residues.get(atom.residueId);
        if (list) list.push(atom);
        else residues.set(atom.residueId, [atom]);
    }
    return [...residues.entries()].map(([residueId, list]) => {
        const trace = TRACE_ATOMS.map(name => list.find(atom => atom.atomName === name)).find(Boolean);
        const point = trace ? Vec3.clone(trace.position) : Vec3.scale(Vec3(),
            list.reduce((sum, atom) => Vec3.add(sum, sum, atom.position), Vec3.zero()), 1 / list.length);
        return { residueId, component: list[0].component, point };
    });
}

function quantile(sorted: number[], q: number): number {
    const index = q * (sorted.length - 1);
    const low = Math.floor(index);
    const high = Math.min(sorted.length - 1, low + 1);
    return sorted[low] + (sorted[high] - sorted[low]) * (index - low);
}

/** Removes the `axis` component of `v` and normalizes it; returns undefined when nothing is left. */
function perpendicular(v: Vec3, axis: Vec3): Vec3 | undefined {
    const result = Vec3.scaleAndAdd(Vec3(), v, axis, -Vec3.dot(v, axis));
    return Vec3.magnitude(result) > 1e-6 ? Vec3.normalize(result, result) : undefined;
}

export interface FlyResidues {
    atoms: MovieFitAtom[];
    chainId: string;
    /** Maps atom coordinates to where the structure is drawn. */
    transform?: (point: Vec3) => Vec3;
}

export interface FlyAxisOptions {
    /** Index of the residue set whose residues label the track; defaults to the first. */
    labelSet?: number;
    /** Use this view direction (made perpendicular to the axis) rather than the flattest side view. */
    view?: Vec3;
    /** Current camera direction and up vector, used to keep the camera on the same side and the right way up. */
    hintView: Vec3;
    hintUp: Vec3;
}

/**
 * Fits one straight track through all residue sets along their longest spread,
 * pointing from the first residue of the first set towards its last.
 * Superposed selections therefore share the same track whichever set labels it.
 */
export function buildFlyAxis(sets: FlyResidues[], options: FlyAxisOptions): FlyAxis {
    const traced = sets.map(set => {
        const residues = traceResidues(set.atoms);
        if (residues.length < 2) throw new Error('Fly along axis needs at least two selected residues.');
        return residues.map(residue => ({ ...residue, chainId: set.chainId, point: set.transform ? set.transform(residue.point) : residue.point }));
    });
    const points = traced.flat().map(residue => residue.point);
    const orient = traced[0];
    const flat = new Float32Array(points.length * 3);
    points.forEach((point, i) => Vec3.toArray(point, flat, i * 3));
    const moments = PrincipalAxes.calculateMomentsAxes(flat);
    const center = moments.origin;
    const spread = [Vec3.magnitude(moments.dirA), Vec3.magnitude(moments.dirB)];
    if (!(spread[0] > 1e-6)) throw new Error('Selected residues are coincident; a fly-along track cannot be made.');
    const axis = Vec3.normalize(Vec3(), moments.dirA);
    if (Vec3.dot(Vec3.sub(Vec3(), orient[orient.length - 1].point, orient[0].point), axis) < 0) Vec3.negate(axis, axis);

    const along = points.map(point => Vec3.dot(Vec3.sub(Vec3(), point, center), axis));
    const sorted = [...along].sort((a, b) => a - b);
    const low = quantile(sorted, TRIM);
    const high = Math.max(quantile(sorted, 1 - TRIM), low + 1e-3);
    const across = points.map((point, i) => Vec3.distance(point, Vec3.scaleAndAdd(Vec3(), center, axis, along[i])))
        .sort((a, b) => a - b);
    const radius = Math.max(MIN_RADIUS, quantile(across, 0.9) + MARGIN);

    const flattest = perpendicular(moments.dirC, axis);
    let view = (options.view && perpendicular(options.view, axis)) ?? flattest ?? perpendicular(options.hintView, axis)
        ?? perpendicular(Math.abs(axis[0]) < 0.9 ? Vec3.create(1, 0, 0) : Vec3.create(0, 1, 0), axis)!;
    if (!options.view && Vec3.dot(view, options.hintView) < 0) view = Vec3.negate(view, view);
    let up = Vec3.normalize(Vec3(), Vec3.cross(Vec3(), axis, view));
    if (Vec3.dot(up, options.hintUp) < 0) up = Vec3.negate(up, up);

    const stations = traced[options.labelSet ?? 0].map(residue => ({
        fraction: Math.max(0, Math.min(1, (Vec3.dot(Vec3.sub(Vec3(), residue.point, center), axis) - low) / (high - low))),
        label: `${residue.chainId} ${residue.component} ${residue.residueId}`,
    })).sort((a, b) => a.fraction - b.fraction);
    return {
        start: Vec3.scaleAndAdd(Vec3(), center, axis, low),
        end: Vec3.scaleAndAdd(Vec3(), center, axis, high),
        view, up, radius, stations,
        elongation: spread[1] > 1e-6 ? spread[0] / spread[1] : Infinity,
    };
}

export function flyAxisPoint(track: FlyAxis, fraction: number): Vec3 {
    return Vec3.lerp(Vec3(), track.start, track.end, Math.max(0, Math.min(1, fraction)));
}

/** Label of the residue whose projection onto the track is closest to `fraction`. */
export function flyAxisLabel(track: FlyAxis, fraction: number): string {
    let best = track.stations[0];
    for (const station of track.stations) {
        if (Math.abs(station.fraction - fraction) < Math.abs(best.fraction - fraction)) best = station;
    }
    return best.label;
}

/** Tracks a point with the fixed viewing direction, distance, up vector and depth slab of `start`. */
export function flySnapshot(start: Camera.Snapshot, point: Vec3): Camera.Snapshot {
    const offset = Vec3.sub(Vec3(), start.position, start.target);
    return { ...start, target: Vec3.clone(point), position: Vec3.add(Vec3(), point, offset), up: Vec3.clone(start.up) };
}
