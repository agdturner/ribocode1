import type { StructurePlaceId } from './placeControls';
import { getResidueInfo } from './residue';

type Vec3 = { x: number; y: number; z: number };

export interface PlaceProxyResidueGroup {
    chainId: string;
    residueIds: string[];
    residueInsCodes: Record<string, string | undefined>;
}

export interface PlaceProxySelection {
    residueGroups: PlaceProxyResidueGroup[];
    evidence: string;
}

type ResidueCandidate = {
    chainId: string;
    residueId: string;
    insCode?: string;
    centroid: Vec3;
};

type ProjectedResidueCandidate = ResidueCandidate & {
    distanceSquared: number;
    progress: number;
};

const PLACE_PROXY_RADIUS: Partial<Record<StructurePlaceId, number>> = {
    'polypeptide-exit-tunnel': 6,
    'trna-path': 4,
};

const PLACE_PROXY_SAMPLE_COUNT: Partial<Record<StructurePlaceId, number>> = {
    'polypeptide-exit-tunnel': 18,
    'trna-path': 10,
};

const PLACE_PROXY_MIN_MARKERS: Partial<Record<StructurePlaceId, number>> = {
    'polypeptide-exit-tunnel': 10,
    'trna-path': 6,
};

function readNumericColumn(column: any, index: number): number | undefined {
    if (!column) return undefined;
    if (typeof column.value === 'function') {
        const value = Number(column.value(index));
        return Number.isFinite(value) ? value : undefined;
    }
    if (Array.isArray(column)) {
        const value = Number(column[index]);
        return Number.isFinite(value) ? value : undefined;
    }
    if (Array.isArray(column.value)) {
        const value = Number(column.value[index]);
        return Number.isFinite(value) ? value : undefined;
    }
    return undefined;
}

function distanceSquared(a: Vec3, b: Vec3): number {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    const dz = a.z - b.z;
    return dx * dx + dy * dy + dz * dz;
}

function buildPolylineFromChainCentroids(chainCentroids: Array<{ chainId: string; centroid: Vec3 }>): Vec3[] {
    if (chainCentroids.length <= 1) return chainCentroids.map(entry => entry.centroid);

    let seedA = chainCentroids[0]!;
    let seedB = chainCentroids[1]!;
    let farthestDistanceSquared = -1;

    for (let i = 0; i < chainCentroids.length; i++) {
        for (let j = i + 1; j < chainCentroids.length; j++) {
            const distanceSq = distanceSquared(chainCentroids[i]!.centroid, chainCentroids[j]!.centroid);
            if (distanceSq > farthestDistanceSquared) {
                farthestDistanceSquared = distanceSq;
                seedA = chainCentroids[i]!;
                seedB = chainCentroids[j]!;
            }
        }
    }

    const axis = {
        x: seedB.centroid.x - seedA.centroid.x,
        y: seedB.centroid.y - seedA.centroid.y,
        z: seedB.centroid.z - seedA.centroid.z,
    };
    const axisNorm = Math.sqrt(axis.x * axis.x + axis.y * axis.y + axis.z * axis.z) || 1;
    const unitAxis = { x: axis.x / axisNorm, y: axis.y / axisNorm, z: axis.z / axisNorm };

    return [...chainCentroids]
        .sort((left, right) => {
            const leftProjection =
                (left.centroid.x - seedA.centroid.x) * unitAxis.x
                + (left.centroid.y - seedA.centroid.y) * unitAxis.y
                + (left.centroid.z - seedA.centroid.z) * unitAxis.z;
            const rightProjection =
                (right.centroid.x - seedA.centroid.x) * unitAxis.x
                + (right.centroid.y - seedA.centroid.y) * unitAxis.y
                + (right.centroid.z - seedA.centroid.z) * unitAxis.z;
            return leftProjection - rightProjection;
        })
        .map(entry => entry.centroid);
}

function inferResidueCentroidsForChain(structure: any, chainId: string): ResidueCandidate[] {
    if (!structure) return [];
    const model = structure?.models?.[0] ?? structure?.model ?? structure?.units?.find((unit: any) => unit?.kind === 0)?.model;
    const x = model?.atomicConformation?.x;
    const y = model?.atomicConformation?.y;
    const z = model?.atomicConformation?.z;
    if (!x || !y || !z) return [];

    const { residueLabels, residueToAtomIds } = getResidueInfo(structure, chainId);
    const centroids: ResidueCandidate[] = [];

    for (const [residueId, atomIds] of Object.entries(residueToAtomIds)) {
        if (!atomIds.length) continue;
        let sumX = 0;
        let sumY = 0;
        let sumZ = 0;
        let count = 0;
        for (const atomId of atomIds) {
            const atomIndex = Number(atomId);
            if (!Number.isFinite(atomIndex)) continue;
            const atomX = readNumericColumn(x, atomIndex);
            const atomY = readNumericColumn(y, atomIndex);
            const atomZ = readNumericColumn(z, atomIndex);
            if (atomX === undefined || atomY === undefined || atomZ === undefined) continue;
            sumX += atomX;
            sumY += atomY;
            sumZ += atomZ;
            count += 1;
        }
        if (count === 0) continue;
        centroids.push({
            chainId,
            residueId,
            insCode: residueLabels.get(residueId)?.insCode || undefined,
            centroid: { x: sumX / count, y: sumY / count, z: sumZ / count },
        });
    }

    return centroids;
}

function projectPointToPolyline(point: Vec3, polyline: Vec3[]): { distanceSquared: number; progress: number } {
    if (polyline.length === 0) return { distanceSquared: Number.POSITIVE_INFINITY, progress: 0 };
    if (polyline.length === 1) return { distanceSquared: distanceSquared(point, polyline[0]!), progress: 0 };

    const segmentLengths: number[] = [];
    let totalLength = 0;
    for (let i = 0; i < polyline.length - 1; i++) {
        const start = polyline[i]!;
        const end = polyline[i + 1]!;
        const segmentLength = Math.sqrt(distanceSquared(start, end));
        segmentLengths.push(segmentLength);
        totalLength += segmentLength;
    }
    if (totalLength <= 0) return { distanceSquared: distanceSquared(point, polyline[0]!), progress: 0 };

    let bestDistanceSquared = Number.POSITIVE_INFINITY;
    let bestProgress = 0;
    let cumulativeBefore = 0;

    for (let i = 0; i < polyline.length - 1; i++) {
        const start = polyline[i]!;
        const end = polyline[i + 1]!;
        const vx = end.x - start.x;
        const vy = end.y - start.y;
        const vz = end.z - start.z;
        const wx = point.x - start.x;
        const wy = point.y - start.y;
        const wz = point.z - start.z;
        const segmentLengthSquared = vx * vx + vy * vy + vz * vz;
        const u = segmentLengthSquared > 0
            ? Math.max(0, Math.min(1, (wx * vx + wy * vy + wz * vz) / segmentLengthSquared))
            : 0;
        const nearest = {
            x: start.x + u * vx,
            y: start.y + u * vy,
            z: start.z + u * vz,
        };
        const distanceSq = distanceSquared(point, nearest);
        if (distanceSq < bestDistanceSquared) {
            bestDistanceSquared = distanceSq;
            const lengthAtProjection = cumulativeBefore + u * segmentLengths[i]!;
            bestProgress = lengthAtProjection / totalLength;
        }
        cumulativeBefore += segmentLengths[i]!;
    }

    return { distanceSquared: bestDistanceSquared, progress: bestProgress };
}

function pickSampledPathResidues(
    candidates: ProjectedResidueCandidate[],
    sampleCount: number,
    minimumMarkers: number,
    radiusSquared: number
) {
    if (candidates.length === 0) return [] as ProjectedResidueCandidate[];
    const withinRadius = candidates.filter(candidate => candidate.distanceSquared <= radiusSquared);
    const source = withinRadius.length > 0 ? withinRadius : candidates;
    const usedKeys = new Set<string>();
    const selected: ProjectedResidueCandidate[] = [];
    const sampleTargets = sampleCount <= 1
        ? [0.5]
        : Array.from({ length: sampleCount }, (_, index) => index / (sampleCount - 1));

    for (const target of sampleTargets) {
        let best: ProjectedResidueCandidate | null = null;
        let bestScore = Number.POSITIVE_INFINITY;
        for (const candidate of source) {
            const key = `${candidate.chainId}:${candidate.residueId}`;
            if (usedKeys.has(key)) continue;
            const progressError = Math.abs(candidate.progress - target);
            const score = progressError * progressError * 9 + candidate.distanceSquared;
            if (score < bestScore) {
                best = candidate;
                bestScore = score;
            }
        }
        if (!best) continue;
        selected.push(best);
        usedKeys.add(`${best.chainId}:${best.residueId}`);
    }

    if (selected.length < minimumMarkers) {
        for (const candidate of [...source].sort((left, right) => left.distanceSquared - right.distanceSquared)) {
            const key = `${candidate.chainId}:${candidate.residueId}`;
            if (usedKeys.has(key)) continue;
            selected.push(candidate);
            usedKeys.add(key);
            if (selected.length >= minimumMarkers) break;
        }
    }

    return selected.sort((left, right) => left.progress - right.progress);
}

export function inferPlaceProxySelection(
    structure: any,
    placeId: StructurePlaceId,
    chainIds: string[]
): PlaceProxySelection | null {
    if ((placeId !== 'polypeptide-exit-tunnel' && placeId !== 'trna-path') || chainIds.length === 0) return null;

    const perChainResidues = chainIds
        .map(chainId => ({ chainId, residues: inferResidueCentroidsForChain(structure, chainId) }))
        .filter(entry => entry.residues.length > 0);
    if (perChainResidues.length === 0) return null;

    const chainCentroids = perChainResidues.map(({ chainId, residues }) => {
        const count = residues.length;
        const total = residues.reduce((accumulator, residue) => ({
            x: accumulator.x + residue.centroid.x,
            y: accumulator.y + residue.centroid.y,
            z: accumulator.z + residue.centroid.z,
        }), { x: 0, y: 0, z: 0 });
        return { chainId, centroid: { x: total.x / count, y: total.y / count, z: total.z / count } };
    });

    const polyline = buildPolylineFromChainCentroids(chainCentroids);
    const projectedCandidates: ProjectedResidueCandidate[] = [];
    for (const { residues } of perChainResidues) {
        for (const residue of residues) {
            const projection = projectPointToPolyline(residue.centroid, polyline);
            projectedCandidates.push({
                ...residue,
                distanceSquared: projection.distanceSquared,
                progress: projection.progress,
            });
        }
    }
    if (projectedCandidates.length === 0) return null;

    const radius = PLACE_PROXY_RADIUS[placeId] ?? 6;
    const sampleCount = PLACE_PROXY_SAMPLE_COUNT[placeId] ?? 12;
    const minimumMarkers = PLACE_PROXY_MIN_MARKERS[placeId] ?? 6;
    const selected = pickSampledPathResidues(projectedCandidates, sampleCount, minimumMarkers, radius * radius);
    if (selected.length === 0) return null;

    const groupsByChain = new Map<string, PlaceProxyResidueGroup>();
    for (const marker of selected) {
        const group = groupsByChain.get(marker.chainId) ?? {
            chainId: marker.chainId,
            residueIds: [],
            residueInsCodes: {},
        };
        if (!group.residueIds.includes(marker.residueId)) {
            group.residueIds.push(marker.residueId);
            group.residueInsCodes[marker.residueId] = marker.insCode;
        }
        groupsByChain.set(marker.chainId, group);
    }

    const residueGroups = Array.from(groupsByChain.values());
    const residueCount = residueGroups.reduce((count, group) => count + group.residueIds.length, 0);
    return {
        residueGroups,
        evidence: `Sampled centerline proxy selected ${residueCount} marker residues across ${residueGroups.length} chains (radius ~${radius}Å).`,
    };
}
