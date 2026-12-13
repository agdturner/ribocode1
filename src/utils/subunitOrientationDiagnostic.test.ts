import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { CIF } from 'molstar/lib/mol-io/reader/cif';
import { trajectoryFromMmCIF } from 'molstar/lib/mol-model-formats/structure/mmcif';
import { Structure } from 'molstar/lib/mol-model/structure';
import type { Model } from 'molstar/lib/mol-model/structure/model';
import { Vec3 } from 'molstar/lib/mol-math/linear-algebra';
import { PrincipalAxes } from 'molstar/lib/mol-math/linear-algebra/matrix/principal-axes';
import { alignDatasetsGeneral, computeBigCentroid } from 'molstar/lib/extensions/ribocode/utils/geometry';
import { align } from 'molstar/lib/mol-model/sequence/alignment/alignment';
import { getRnaOneLetterCode } from 'molstar/lib/mol-model/sequence/constants';
import { fitExperimentalInitialAlignment } from './experimentalInitialAlignment';
import { getSubunitToChainIds } from './subunit';
import { logTestDiagnostic } from './testDiagnostics';

type Point = { x: number; y: number; z: number; type: string; key: string };
type Group = 'Large' | 'Small';
type Clouds = Record<Group, Point[]>;
type Transform = (point: Point) => Vec3;
type MatchedPoints = Array<{ reference: Point; moving: Point }>;

async function loadFixture(name: string) {
    const parsed = await CIF.parseText(readFileSync(`data/input/${name}`, 'utf8')).run();
    if (parsed.isError) throw new Error(parsed.message);
    const trajectory = await trajectoryFromMmCIF(parsed.result.blocks[0]).run();
    if (!trajectory.frameCount) throw new Error(`${name} contains no model`);
    const model = trajectory.representative;
    return { model, ...extractPoints(model) };
}

function extractPoints(model: Model) {
    const { atoms, chains, residues, chainAtomSegments, residueAtomSegments } = model.atomicHierarchy;
    const { x, y, z } = model.atomicConformation;
    const center = computeBigCentroid(Array.from(x), Array.from(y), Array.from(z));
    const assignments = getSubunitToChainIds(Structure.ofModel(model)).subunitToChainIds;
    const clouds: Clouds = { Large: [], Small: [] };
    const phosphorus: Point[] = [];
    const protein: Point[] = [];
    for (let i = 0; i < x.length; i++) {
        if (![x[i], y[i], z[i]].every(Number.isFinite)) continue;
        const atomName = atoms.label_atom_id.value(i);
        const type = atoms.type_symbol.value(i);
        if (atomName !== "C4'" && atomName !== 'CA' && type !== 'P') continue;
        const chain = chains.auth_asym_id.value(chainAtomSegments.index[i]);
        const residue = residueAtomSegments.index[i];
        const point = {
            x: x[i] - center[0], y: y[i] - center[1], z: z[i] - center[2], type,
            key: JSON.stringify([chain, residues.auth_seq_id.value(residue), residues.pdbx_PDB_ins_code.value(residue),
                atoms.label_comp_id.value(i), atomName, atoms.label_alt_id.value(i)]),
        };
        if (type === 'P') phosphorus.push(point);
        if (atomName === 'CA' && type === 'C') protein.push(point);
        if (atomName === "C4'" || (atomName === 'CA' && type === 'C')) {
            for (const group of ['Large', 'Small'] as const) {
                if (assignments.get(group)?.has(chain)) clouds[group].push(point);
            }
        }
    }
    return { clouds, phosphorus, protein };
}

function sample(points: Point[], count = 400) {
    if (points.length <= count) return points;
    return Array.from({ length: count }, (_, i) => points[Math.floor(i * points.length / count)]);
}

function frame(clouds: Clouds) {
    if (clouds.Large.length < 50 || clouds.Small.length < 50) return undefined;
    const centroid = (points: Point[]) => {
        const sum = points.reduce((v, p) => Vec3.add(v, v, Vec3.create(p.x, p.y, p.z)), Vec3());
        return Vec3.scale(sum, sum, 1 / points.length);
    };
    const large = centroid(clouds.Large);
    const small = centroid(clouds.Small);
    const axis = Vec3.sub(Vec3(), small, large);
    if (Vec3.magnitude(axis) < 1e-6) return undefined;
    Vec3.normalize(axis, axis);
    const coords = clouds.Large.flatMap(p => [p.x, p.y, p.z]);
    const principal = PrincipalAxes.calculateMomentsAxes(coords).dirA;
    const transverse = Vec3.scaleAndAdd(Vec3(), principal, axis, -Vec3.dot(principal, axis));
    if (Vec3.magnitude(transverse) < 1e-6) return undefined;
    Vec3.normalize(transverse, transverse);
    const third = Vec3.normalize(Vec3(), Vec3.cross(Vec3(), axis, transverse));
    return { origin: Vec3.scale(Vec3(), Vec3.add(Vec3(), large, small), 0.5), axis, transverse, third };
}

function shapeOrientation(reference: Clouds, moving: Clouds) {
    const ref = frame(reference);
    const mov = frame(moving);
    if (!ref || !mov) return { status: 'unfitted' as const };
    const refSamples = { Large: sample(reference.Large), Small: sample(reference.Small) };
    const movSamples = { Large: sample(moving.Large), Small: sample(moving.Small) };
    const candidates = Array.from({ length: 24 }, (_, index) => {
        const angle = 2 * Math.PI * index / 24;
        const yAxis = Vec3.scaleAndAdd(Vec3(), Vec3.scale(Vec3(), ref.transverse, Math.cos(angle)), ref.third, Math.sin(angle));
        const zAxis = Vec3.cross(Vec3(), ref.axis, yAxis);
        const transform: Transform = p => {
            const relative = Vec3.sub(Vec3(), Vec3.create(p.x, p.y, p.z), mov.origin);
            const out = Vec3.clone(ref.origin);
            Vec3.scaleAndAdd(out, out, ref.axis, Vec3.dot(relative, mov.axis));
            Vec3.scaleAndAdd(out, out, yAxis, Vec3.dot(relative, mov.transverse));
            return Vec3.scaleAndAdd(out, out, zAxis, Vec3.dot(relative, mov.third));
        };
        const nearest = (a: Array<{ x: number; y: number; z: number }>, b: Array<{ x: number; y: number; z: number }>) =>
            a.reduce((sum, p) => sum + Math.min(...b.map(q => (p.x - q.x) ** 2 + (p.y - q.y) ** 2 + (p.z - q.z) ** 2)), 0) / a.length;
        const score = (['Large', 'Small'] as const).reduce((sum, group) => {
            const transformed = movSamples[group].map(p => {
                const v = transform(p);
                return { x: v[0], y: v[1], z: v[2] };
            });
            return sum + nearest(transformed, refSamples[group]) + nearest(refSamples[group], transformed);
        }, 0) / 4;
        return { angle, score, transform };
    }).sort((a, b) => a.score - b.score);
    const best = candidates[0];
    const distinct = candidates.find(candidate => {
        const distance = Math.abs(candidate.angle - best.angle);
        return Math.min(distance, 2 * Math.PI - distance) >= Math.PI / 3 - 1e-8;
    });
    if (!distinct) throw new Error('No distinct orientation candidate');
    return { status: 'fitted' as const, best, second: candidates[1], distinct };
}

function orientationSignals(reference: Clouds, moving: Clouds, result: ReturnType<typeof shapeOrientation>) {
    if (result.status !== 'fitted') return { status: result.status };
    const radius = (points: Point[]) => {
        const center = points.reduce((sum, p) => Vec3.add(sum, sum, Vec3.create(p.x, p.y, p.z)), Vec3());
        Vec3.scale(center, center, 1 / points.length);
        return Math.sqrt(points.reduce((sum, p) => sum
            + (p.x - center[0]) ** 2 + (p.y - center[1]) ** 2 + (p.z - center[2]) ** 2, 0) / points.length);
    };
    const scale = (['Large', 'Small'] as const).reduce((sum, group) =>
        sum + radius(reference[group]) + radius(moving[group]), 0) / 4;
    if (!Number.isFinite(scale) || scale < 1e-6) return { status: 'degenerate' as const };
    const best = Math.sqrt(result.best.score);
    const distinct = Math.sqrt(result.distinct.score);
    if (!Number.isFinite(best) || !Number.isFinite(distinct)) return { status: 'invalid score' as const };
    return {
        status: 'measured' as const,
        normalizedScore: best / scale,
        distinctGap: (distinct - best) / scale,
        largeCountRatio: Math.min(reference.Large.length, moving.Large.length) / Math.max(reference.Large.length, moving.Large.length),
        smallCountRatio: Math.min(reference.Small.length, moving.Small.length) / Math.max(reference.Small.length, moving.Small.length),
    };
}

// Illustrative thresholds for this offline experiment only; not calibrated for application use.
function hypotheticalScreen(reference: Clouds, moving: Clouds, result: ReturnType<typeof shapeOrientation>) {
    const signals = orientationSignals(reference, moving, result);
    if (signals.status !== 'measured') return { outcome: 'abstain' as const, reasons: [signals.status], signals };
    const reasons: string[] = [];
    if (signals.distinctGap < 0.02) reasons.push('ambiguous orientation');
    if (signals.largeCountRatio < 0.5 || signals.smallCountRatio < 0.5) reasons.push('unbalanced point counts');
    if (signals.normalizedScore > 0.22) reasons.push('poor shape match');
    return { outcome: reasons.length ? 'abstain' as const : 'candidate for review' as const, reasons, signals };
}

function pairs(moving: Point[], reference: Point[]) {
    const unique = (points: Point[]) => {
        const map = new Map<string, Point>();
        const duplicates = new Set<string>();
        for (const point of points) {
            if (map.has(point.key)) duplicates.add(point.key);
            else map.set(point.key, point);
        }
        for (const key of duplicates) map.delete(key);
        return map;
    };
    const ref = unique(reference);
    return Array.from(unique(moving), ([key, point]) => ({ moving: point, reference: ref.get(key) }))
        .filter((pair): pair is { moving: Point; reference: Point } => pair.reference !== undefined);
}

function crossSpeciesRnaPairs(reference: Point[], moving: Point[], referenceChain: string, movingChain: string) {
    const anchors = (points: Point[], chain: string) => {
        const byResidue = new Map<string, { code: string; point: Point }>();
        const duplicates = new Set<string>();
        for (const point of points) {
            const [id, seq, ins, component, name] = JSON.parse(point.key) as string[];
            if (id !== chain || name !== 'P') continue;
            const key = JSON.stringify([seq, ins]);
            if (byResidue.has(key)) duplicates.add(key);
            else byResidue.set(key, { code: getRnaOneLetterCode(component), point });
        }
        for (const key of duplicates) byResidue.delete(key);
        return Array.from(byResidue.values());
    };
    const ref = anchors(reference, referenceChain);
    const mov = anchors(moving, movingChain);
    if (!ref.length || !mov.length) throw new Error(`Missing RNA P anchors for ${referenceChain}/${movingChain}`);
    const result = align(ref.map(a => a.code), mov.map(a => a.code));
    const matched: Array<{ reference: Point; moving: Point }> = [];
    let ri = 0, mi = 0, aligned = 0;
    for (let i = 0; i < result.aliA.length; i++) {
        const a = result.aliA[i], b = result.aliB[i];
        if (a !== '-' && b !== '-') {
            aligned++;
            if (a !== 'X' && a === b) matched.push({ reference: ref[ri].point, moving: mov[mi].point });
        }
        if (a !== '-') ri++;
        if (b !== '-') mi++;
    }
    if (ri !== ref.length || mi !== mov.length) throw new Error('RNA sequence alignment did not cover both chains');
    return { matched, referenceCount: ref.length, movingCount: mov.length, aligned, identity: matched.length / aligned };
}

function findRnaChain(model: Model, subunit: 'small' | 'large') {
    const description = subunit === 'small'
        ? /^(?:18S\s+(?:rRNA|ribosomal RNA)|ribosomal RNA\s+18S)$/i
        : /^(?:(?:25|28)S\s+(?:rRNA|ribosomal RNA)|ribosomal RNA\s+(?:25|28)S)$/i;
    const matches = getSubunitToChainIds(Structure.ofModel(model)).evidence.filter(row => description.test(row.description));
    if (matches.length !== 1) throw new Error(`Expected exactly one ${subunit} rRNA chain, found ${matches.length}`);
    return matches[0].chainId;
}

function rmsd(matched: Array<{ moving: Point; reference: Point }>, transform: Transform) {
    if (!matched.length) throw new Error('No independent evaluation points.');
    return Math.sqrt(matched.reduce((sum, pair) => {
        const p = transform(pair.moving);
        return sum + (p[0] - pair.reference.x) ** 2 + (p[1] - pair.reference.y) ** 2 + (p[2] - pair.reference.z) ** 2;
    }, 0) / matched.length);
}

function directedLandmarks(small: MatchedPoints, large: MatchedPoints, transform: Transform) {
    const centroid = (matched: MatchedPoints, side: 'reference' | 'moving') => {
        const sum = Vec3();
        for (const pair of matched) {
            const point = side === 'moving' ? transform(pair.moving) : Vec3.create(pair.reference.x, pair.reference.y, pair.reference.z);
            Vec3.add(sum, sum, point);
        }
        return Vec3.scale(sum, sum, 1 / matched.length);
    };
    const compare = (start: MatchedPoints, end: MatchedPoints) => {
        if (start.length < 4 || end.length < 4) return { status: 'unavailable' as const, reason: 'insufficient matched landmarks' };
        const ref = Vec3.sub(Vec3(), centroid(end, 'reference'), centroid(start, 'reference'));
        const mov = Vec3.sub(Vec3(), centroid(end, 'moving'), centroid(start, 'moving'));
        const referenceLength = Vec3.magnitude(ref), movingLength = Vec3.magnitude(mov);
        if (!Number.isFinite(referenceLength) || !Number.isFinite(movingLength) || referenceLength < 1e-6 || movingLength < 1e-6) {
            return { status: 'unavailable' as const, reason: 'degenerate landmark direction' };
        }
        const cosine = Math.max(-1, Math.min(1, Vec3.dot(ref, mov) / (referenceLength * movingLength)));
        return { status: 'measured' as const, degrees: Math.acos(cosine) * 180 / Math.PI, referenceLength, movingLength };
    };
    const quarter = Math.floor(small.length / 4);
    return {
        largeToSmall: compare(large, small),
        smallStartToEnd: compare(small.slice(0, quarter), small.slice(small.length - quarter)),
    };
}

function fitTransform(fit: { rotmat: number[]; centroid: ArrayLike<number>; centroidReference: ArrayLike<number> }): Transform {
    return p => {
        const x = p.x - fit.centroid[0], y = p.y - fit.centroid[1], z = p.z - fit.centroid[2];
        return Vec3.create(
            fit.rotmat[0] * x + fit.rotmat[1] * y + fit.rotmat[2] * z + fit.centroidReference[0],
            fit.rotmat[3] * x + fit.rotmat[4] * y + fit.rotmat[5] * z + fit.centroidReference[1],
            fit.rotmat[6] * x + fit.rotmat[7] * y + fit.rotmat[8] * z + fit.centroidReference[2],
        );
    };
}

describe('offline subunit orientation investigation', () => {
    it('measures directed vectors and reports absent or degenerate landmarks', () => {
        const point = (x: number, y: number): Point => ({ x, y, z: 0, type: 'P', key: `${x}:${y}` });
        const group = (p: Point): MatchedPoints => Array.from({ length: 16 }, () => ({ reference: p, moving: p }));
        const small = [...group(point(0, 0)).slice(0, 4), ...group(point(0, 1)).slice(0, 8), ...group(point(0, 2)).slice(0, 4)];
        const large = group(point(-2, 1));
        const identity: Transform = p => Vec3.create(p.x, p.y, p.z);
        const halfTurn: Transform = p => Vec3.create(-p.x + 7, -p.y - 3, p.z + 5);
        const unchanged = directedLandmarks(small, large, identity);
        const flipped = directedLandmarks(small, large, halfTurn);
        for (const direction of [unchanged.largeToSmall, unchanged.smallStartToEnd]) {
            expect(direction.status).toBe('measured');
            if (direction.status === 'measured') expect(direction.degrees).toBeCloseTo(0, 6);
        }
        for (const direction of [flipped.largeToSmall, flipped.smallStartToEnd]) {
            expect(direction.status).toBe('measured');
            if (direction.status === 'measured') expect(direction.degrees).toBeCloseTo(180, 6);
        }
        const aroundSubunitAxis = directedLandmarks(small, large, p => Vec3.create(p.x, -p.y, -p.z));
        expect(aroundSubunitAxis.largeToSmall.status).toBe('measured');
        expect(aroundSubunitAxis.smallStartToEnd.status).toBe('measured');
        if (aroundSubunitAxis.largeToSmall.status === 'measured' && aroundSubunitAxis.smallStartToEnd.status === 'measured') {
            expect(aroundSubunitAxis.largeToSmall.degrees).toBeCloseTo(0, 6);
            expect(aroundSubunitAxis.smallStartToEnd.degrees).toBeCloseTo(180, 6);
        }
        expect(directedLandmarks(small, [], identity).largeToSmall.status).toBe('unavailable');
        expect(directedLandmarks(group(point(0, 0)), large, identity).smallStartToEnd)
            .toMatchObject({ status: 'unavailable', reason: 'degenerate landmark direction' });
        expect(directedLandmarks(small.slice(0, 12), large, identity).smallStartToEnd.status).toBe('unavailable');
    });

    for (const file of ['9EHO.cif', '9SPJ.cif', '9YGM.cif']) {
        it.skipIf(!existsSync(`data/input/${file}`))(
            `evaluates optional 6XU6/${file} cross-species 18S and LSU landmarks`, async () => {
                const reference = await loadFixture('6XU6.cif');
                const moving = await loadFixture(file);
                const classification = getSubunitToChainIds(Structure.ofModel(moving.model));
                const rna18 = crossSpeciesRnaPairs(reference.phosphorus, moving.phosphorus, 'B2', findRnaChain(moving.model, 'small'));
                const rnaLarge = crossSpeciesRnaPairs(reference.phosphorus, moving.phosphorus, 'A5', findRnaChain(moving.model, 'large'));
                expect(rna18.matched.length).toBeGreaterThan(500);
                expect(rnaLarge.matched.length).toBeGreaterThan(500);
                const measure = (transform: Transform) => ({
                    rna18: rmsd(rna18.matched, transform), rnaLarge: rmsd(rnaLarge.matched, transform),
                    directions: directedLandmarks(rna18.matched, rnaLarge.matched, transform),
                });
                const baseline = alignDatasetsGeneral(moving.phosphorus, reference.phosphorus, () => true);
                const shape = shapeOrientation(reference.clouds, moving.clouds);
                const rna = fitExperimentalInitialAlignment(reference.model, moving.model);
                const hash = createHash('sha256').update(readFileSync(`data/input/${file}`)).digest('hex');
                logTestDiagnostic(`[Cross-species experiment 6XU6/${file}] ${JSON.stringify({
                    sha256: hash,
                    counts: classification.confidence.metrics,
                    landmarks: {
                        small: { pairs: rna18.matched.length, identity: rna18.identity },
                        large: { pairs: rnaLarge.matched.length, identity: rnaLarge.identity },
                    },
                    baseline: measure(fitTransform(baseline)),
                    shape: shape.status === 'fitted'
                        ? { screen: hypotheticalScreen(reference.clouds, moving.clouds, shape), ...measure(shape.best.transform) }
                        : { status: shape.status },
                    rna: rna.status === 'unfitted'
                        ? { status: rna.status, reason: rna.reason }
                        : { status: rna.status, pairCount: rna.pairCount },
                })}\n`);
            }, 120000,
        );
    }

    it.skipIf(!['9HES.cif', '9H3G.cif'].every(name => existsSync(`data/input/${name}`)))(
        'compares optional Arabidopsis 9HES/9H3G fixtures', async () => {
            const reference = await loadFixture('9HES.cif');
            const moving = await loadFixture('9H3G.cif');
            const summary = (fixture: typeof reference) => {
                const classification = getSubunitToChainIds(Structure.ofModel(fixture.model));
                return {
                    counts: classification.confidence.metrics,
                    clouds: { Large: fixture.clouds.Large.length, Small: fixture.clouds.Small.length },
                    unassignedDescriptionExamples: classification.evidence
                        .filter(row => row.assignment === 'Other' && /ribosomal subunit protein/i.test(row.description))
                        .slice(0, 4).map(row => row.description),
                };
            };
            const pPairs = pairs(moving.phosphorus, reference.phosphorus);
            const caPairs = pairs(moving.protein, reference.protein);
            const report = (transform: Transform) => ({
                phosphorus: pPairs.length ? { pairs: pPairs.length, rmsd: rmsd(pPairs, transform) } : { pairs: 0 },
                protein: caPairs.length ? { pairs: caPairs.length, rmsd: rmsd(caPairs, transform) } : { pairs: 0 },
            });
            const baseline = alignDatasetsGeneral(moving.phosphorus, reference.phosphorus, () => true);
            const shape = shapeOrientation(reference.clouds, moving.clouds);
            const rna = fitExperimentalInitialAlignment(reference.model, moving.model);
            const rnaResult = (() => {
                if (rna.status === 'unfitted') return { status: rna.status, reason: rna.reason };
                if (!('rotMat' in rna.alignmentData)) throw new Error('RNA fit did not return a rigid transform');
                return {
                    status: rna.status, pairCount: rna.pairCount,
                    ...report(fitTransform({
                        rotmat: rna.alignmentData.rotMat,
                        centroid: rna.alignmentData.centroid,
                        centroidReference: rna.alignmentData.centroidReference,
                    })),
                };
            })();
            const digest = (name: string) => createHash('sha256').update(readFileSync(`data/input/${name}`)).digest('hex');
            logTestDiagnostic(`[Arabidopsis held-in experiment] ${JSON.stringify({
                sha256: { reference: digest('9HES.cif'), moving: digest('9H3G.cif') },
                reference: summary(reference), moving: summary(moving),
                baseline: report(fitTransform(baseline)),
                shape: shape.status === 'fitted'
                    ? { status: shape.status, screen: hypotheticalScreen(reference.clouds, moving.clouds, shape), ...report(shape.best.transform) }
                    : { status: shape.status },
                rna: rnaResult,
            })}\n`);
            expect(pPairs.length).toBeGreaterThan(0);
            expect(caPairs.length).toBeGreaterThan(0);
        }, 120000,
    );

    it.skipIf(!existsSync('data/input/9HES.cif'))(
        'evaluates held-out 9H6I against 9HES with fixed directed landmarks', async () => {
            const reference = await loadFixture('9HES.cif');
            const moving = await loadFixture('9H6I.cif');
            const small = crossSpeciesRnaPairs(reference.phosphorus, moving.phosphorus,
                findRnaChain(reference.model, 'small'), findRnaChain(moving.model, 'small'));
            const large = crossSpeciesRnaPairs(reference.phosphorus, moving.phosphorus,
                findRnaChain(reference.model, 'large'), findRnaChain(moving.model, 'large'));
            expect(small.matched.length).toBeGreaterThan(0);
            expect(large.matched.length).toBeGreaterThan(0);
            const measure = (transform: Transform) => ({
                smallRmsd: rmsd(small.matched, transform),
                largeRmsd: rmsd(large.matched, transform),
                directions: directedLandmarks(small.matched, large.matched, transform),
            });
            const baseline = alignDatasetsGeneral(moving.phosphorus, reference.phosphorus, () => true);
            const shape = shapeOrientation(reference.clouds, moving.clouds);
            const rna = fitExperimentalInitialAlignment(reference.model, moving.model);
            const rnaResult = (() => {
                if (rna.status === 'unfitted') return { status: rna.status, reason: rna.reason };
                if (!('rotMat' in rna.alignmentData)) throw new Error('RNA fit did not return a rigid transform');
                return { status: rna.status, pairCount: rna.pairCount, ...measure(fitTransform({
                        rotmat: rna.alignmentData.rotMat,
                        centroid: rna.alignmentData.centroid,
                        centroidReference: rna.alignmentData.centroidReference,
                    })) };
            })();
            logTestDiagnostic(`[Held-out 9HES/9H6I] ${JSON.stringify({
                sha256: createHash('sha256').update(readFileSync('data/input/9H6I.cif')).digest('hex'),
                landmarks: {
                    small: { pairs: small.matched.length, identity: small.identity },
                    large: { pairs: large.matched.length, identity: large.identity },
                },
                baseline: measure(fitTransform(baseline)),
                shape: shape.status === 'fitted'
                    ? { screen: hypotheticalScreen(reference.clouds, moving.clouds, shape), ...measure(shape.best.transform) }
                    : { status: shape.status },
                rna: rnaResult,
            })}\n`);
        }, 120000,
    );

    it('compares coarse shape, file-order and RNA-anchor fits on 6XU6/6xu8', async () => {
        const reference = await loadFixture('6XU6.cif');
        const moving = await loadFixture('6xu8.cif');
        const shape = shapeOrientation(reference.clouds, moving.clouds);
        expect(shape.status).toBe('fitted');
        if (shape.status !== 'fitted') throw new Error('Shape orientation unavailable');
        const baseline = alignDatasetsGeneral(moving.phosphorus, reference.phosphorus, () => true);
        const rna = fitExperimentalInitialAlignment(reference.model, moving.model);
        expect(rna.status).toBe('fitted');
        if (rna.status !== 'fitted') throw new Error(rna.reason);
        if (!('rotMat' in rna.alignmentData)) throw new Error('RNA fit did not return a rigid transform');
        const rnaTransform = fitTransform({
            rotmat: rna.alignmentData.rotMat,
            centroid: rna.alignmentData.centroid,
            centroidReference: rna.alignmentData.centroidReference,
        });
        const pPairs = pairs(moving.phosphorus, reference.phosphorus);
        const caPairs = pairs(moving.protein, reference.protein);
        const smallLandmarks = crossSpeciesRnaPairs(reference.phosphorus, moving.phosphorus, 'B2', 'B2').matched;
        const largeLandmarks = crossSpeciesRnaPairs(reference.phosphorus, moving.phosphorus, 'A5', 'A5').matched;
        expect(pPairs.length).toBeGreaterThan(5000);
        expect(caPairs.length).toBeGreaterThan(10000);
        const report = (transform: Transform) => ({ pRmsd: rmsd(pPairs, transform), caRmsd: rmsd(caPairs, transform) });
        const results = {
            referenceCounts: { Large: reference.clouds.Large.length, Small: reference.clouds.Small.length },
            movingCounts: { Large: moving.clouds.Large.length, Small: moving.clouds.Small.length },
            shapeScore: Math.sqrt(shape.best.score),
            nextShapeScore: Math.sqrt(shape.second.score),
            distinctShapeScore: Math.sqrt(shape.distinct.score),
            signals: orientationSignals(reference.clouds, moving.clouds, shape),
            baseline: report(fitTransform(baseline)),
            shape: report(shape.best.transform),
            rna: report(rnaTransform),
            directions: {
                baseline: directedLandmarks(smallLandmarks, largeLandmarks, fitTransform(baseline)),
                shape: directedLandmarks(smallLandmarks, largeLandmarks, shape.best.transform),
                rna: directedLandmarks(smallLandmarks, largeLandmarks, rnaTransform),
            },
        };
        logTestDiagnostic(`[Subunit orientation experiment 6XU6/6xu8] ${JSON.stringify(results)}\n`);
        expect(Object.values(results.shape).every(Number.isFinite)).toBe(true);
        expect(results.baseline.pRmsd).toBeGreaterThan(100);
        expect(results.shape.pRmsd).toBeLessThan(10);
        expect(results.rna.pRmsd).toBeLessThan(4);
        expect(hypotheticalScreen(reference.clouds, moving.clouds, shape).outcome).toBe('candidate for review');

        const scalePoint = (p: Point): Point => ({ ...p, x: p.x * 2, y: p.y * 2, z: p.z * 2 });
        const scaledReference = { Large: reference.clouds.Large.map(scalePoint), Small: reference.clouds.Small.map(scalePoint) };
        const scaledMoving = { Large: moving.clouds.Large.map(scalePoint), Small: moving.clouds.Small.map(scalePoint) };
        const scaledSignals = orientationSignals(scaledReference, scaledMoving, shapeOrientation(scaledReference, scaledMoving));
        expect(scaledSignals.status).toBe('measured');
        if (scaledSignals.status === 'measured' && results.signals.status === 'measured') {
            expect(scaledSignals.normalizedScore).toBeCloseTo(results.signals.normalizedScore, 6);
            expect(scaledSignals.distinctGap).toBeCloseTo(results.signals.distinctGap, 6);
        }

        const partialClouds = {
            Large: moving.clouds.Large.slice(0, Math.floor(moving.clouds.Large.length / 4)),
            Small: moving.clouds.Small,
        };
        const partial = shapeOrientation(reference.clouds, partialClouds);
        expect(partial.status).toBe('fitted');
        if (partial.status === 'fitted') {
            logTestDiagnostic(`[Subunit orientation experiment partial large cloud] ${JSON.stringify({
                retainedLargeFraction: 0.25,
                shapeScore: Math.sqrt(partial.best.score),
                signals: orientationSignals(reference.clouds, partialClouds, partial),
                screen: hypotheticalScreen(reference.clouds, partialClouds, partial),
                ...report(partial.best.transform),
            })}\n`);
            expect(hypotheticalScreen(reference.clouds, partialClouds, partial).reasons).toContain('unbalanced point counts');
        }

        const rotate = (p: Point): Point => ({ ...p, x: p.z + 35, y: p.x - 20, z: p.y + 15 });
        const moved = { Large: reference.clouds.Large.map(rotate), Small: reference.clouds.Small.map(rotate) };
        const rotatedFit = shapeOrientation(reference.clouds, moved);
        expect(rotatedFit.status).toBe('fitted');
        if (rotatedFit.status === 'fitted') {
            const matching = pairs([...moved.Large, ...moved.Small], [...reference.clouds.Large, ...reference.clouds.Small]);
            expect(rmsd(matching, rotatedFit.best.transform)).toBeLessThan(1e-3);
        }
        const rotatedMoving = { Large: moving.clouds.Large.map(rotate), Small: moving.clouds.Small.map(rotate) };
        const rotatedPairFit = shapeOrientation(reference.clouds, rotatedMoving);
        expect(rotatedPairFit.status).toBe('fitted');
        if (rotatedPairFit.status === 'fitted') {
            const rotatedPPairs = pairs(moving.phosphorus.map(rotate), reference.phosphorus);
            expect(rmsd(rotatedPPairs, rotatedPairFit.best.transform)).toBeCloseTo(results.shape.pRmsd, 3);
        }
        expect(shapeOrientation(reference.clouds, { ...moving.clouds, Small: [] }).status).toBe('unfitted');
        const withoutChain = (points: Point[], id: string) =>
            points.filter(point => (JSON.parse(point.key) as string[])[0] !== id);
        const variants: Array<[string, Clouds]> = [
            ['without 28S A5', { ...moving.clouds, Large: withoutChain(moving.clouds.Large, 'A5') }],
            ['without 18S B2', { ...moving.clouds, Small: withoutChain(moving.clouds.Small, 'B2') }],
            ['swapped assignments', { Large: moving.clouds.Small, Small: moving.clouds.Large }],
            ['reversed atom order', { Large: [...moving.clouds.Large].reverse(), Small: [...moving.clouds.Small].reverse() }],
        ];
        for (const [name, clouds] of variants) {
            const variant = shapeOrientation(reference.clouds, clouds);
            logTestDiagnostic(`[Subunit orientation sensitivity] ${JSON.stringify({
                name, largeCount: clouds.Large.length, smallCount: clouds.Small.length,
                status: variant.status,
                ...(variant.status === 'fitted' ? {
                    shapeScore: Math.sqrt(variant.best.score),
                    nextShapeScore: Math.sqrt(variant.second.score),
                    distinctShapeScore: Math.sqrt(variant.distinct.score),
                    signals: orientationSignals(reference.clouds, clouds, variant),
                    screen: hypotheticalScreen(reference.clouds, clouds, variant),
                    fullStructureDirections: directedLandmarks(smallLandmarks, largeLandmarks, variant.best.transform),
                    ...report(variant.best.transform),
                } : {}),
            })}\n`);
            if (name === 'swapped assignments') {
                expect(variant.status).toBe('fitted');
                if (variant.status === 'fitted') {
                    expect(report(variant.best.transform).pRmsd).toBeGreaterThan(100);
                    expect(hypotheticalScreen(reference.clouds, clouds, variant).reasons).toContain('ambiguous orientation');
                    const direction = directedLandmarks(smallLandmarks, largeLandmarks, variant.best.transform).largeToSmall;
                    expect(direction.status).toBe('measured');
                    if (direction.status === 'measured') expect(direction.degrees).toBeGreaterThan(160);
                }
            }
        }
        const angle = Math.PI * 37 / 180;
        const rotateObliquely = (p: Point): Point => ({
            ...p,
            x: Math.cos(angle) * p.x - Math.sin(angle) * p.y + 13,
            y: Math.sin(angle) * p.x + Math.cos(angle) * p.y - 7,
            z: p.z + 24,
        });
        const rotatedOblique = shapeOrientation(reference.clouds, {
            Large: moving.clouds.Large.map(rotateObliquely),
            Small: moving.clouds.Small.map(rotateObliquely),
        });
        expect(rotatedOblique.status).toBe('fitted');
        if (rotatedOblique.status === 'fitted') {
            expect(rmsd(pairs(moving.phosphorus.map(rotateObliquely), reference.phosphorus),
                rotatedOblique.best.transform)).toBeCloseTo(results.shape.pRmsd, 3);
        }
        const bothPartial = {
            Large: reference.clouds.Large.slice(0, Math.floor(reference.clouds.Large.length / 4)),
            Small: reference.clouds.Small.slice(0, Math.floor(reference.clouds.Small.length / 4)),
        };
        const partialCopy = {
            Large: bothPartial.Large.map(rotateObliquely),
            Small: bothPartial.Small.map(rotateObliquely),
        };
        const bothPartialFit = shapeOrientation(bothPartial, partialCopy);
        const partialScreen = hypotheticalScreen(bothPartial, partialCopy, bothPartialFit);
        logTestDiagnostic(`[Subunit orientation balanced partial] ${JSON.stringify(partialScreen)}\n`);
        expect(partialScreen.outcome).toBe('candidate for review');
    }, 120000);

    it('demonstrates rotational ambiguity in symmetric point clouds', () => {
        const ring = (x: number): Point[] => Array.from({ length: 240 }, (_, i) => {
            const angle = 2 * Math.PI * i / 240;
            return { x, y: 30 * Math.cos(angle), z: 30 * Math.sin(angle), type: 'C', key: `${x}:${i}` };
        });
        const clouds = { Large: ring(-20), Small: ring(20) };
        const result = shapeOrientation(clouds, clouds);
        expect(result.status).toBe('fitted');
        if (result.status !== 'fitted') throw new Error('Symmetric clouds could not be evaluated');
        logTestDiagnostic(`[Subunit orientation symmetry] ${JSON.stringify({
            status: result.status,
            best: Math.sqrt(result.best.score),
            second: Math.sqrt(result.second.score),
            distinct: Math.sqrt(result.distinct.score),
            signals: orientationSignals(clouds, clouds, result),
            angleDifferenceDegrees: Math.abs(result.best.angle - result.second.angle) * 180 / Math.PI,
        })}\n`);
        expect(Math.abs(result.best.score - result.second.score)).toBeLessThan(1e-10);
        expect(Math.abs(result.best.score - result.distinct.score)).toBeLessThan(1e-10);
        expect(hypotheticalScreen(clouds, clouds, result).reasons).toContain('ambiguous orientation');
    });

    it('evaluates partial pre-40S and protein-only fixtures', async () => {
        const whole = await loadFixture('6XU6.cif');
        const weakReference = await loadFixture('7WTT.cif');
        const weakMoving = await loadFixture('7WTZ.cif');
        const protein = await loadFixture('AF-Q13895-F1-model_v6.cif');
        const result = shapeOrientation(weakReference.clouds, weakMoving.clouds);
        const rna = fitExperimentalInitialAlignment(weakReference.model, weakMoving.model);
        expect(rna.status).toBe('fitted');
        if (rna.status !== 'fitted' || !('rotMat' in rna.alignmentData)) throw new Error('Expected an RNA rigid fit');
        const pPairs = pairs(weakMoving.phosphorus, weakReference.phosphorus);
        const caPairs = pairs(weakMoving.protein, weakReference.protein);
        expect(pPairs.length).toBeGreaterThan(0);
        expect(caPairs.length).toBeGreaterThan(0);
        const report = (transform: Transform) => ({
            phosphorus: { pairs: pPairs.length, rmsd: rmsd(pPairs, transform) },
            protein: { pairs: caPairs.length, rmsd: rmsd(caPairs, transform) },
        });
        const baseline = alignDatasetsGeneral(weakMoving.phosphorus, weakReference.phosphorus, () => true);
        const proteinRna = fitExperimentalInitialAlignment(weakReference.model, protein.model);
        const partialSmall = crossSpeciesRnaPairs(weakReference.phosphorus, weakMoving.phosphorus,
            findRnaChain(weakReference.model, 'small'), findRnaChain(weakMoving.model, 'small')).matched;
        const partialDirections = directedLandmarks(partialSmall, [], fitTransform(baseline));
        logTestDiagnostic(`[Subunit orientation experiment weak/non-ribosomal] ${JSON.stringify({
            weakReference: { counts: getSubunitToChainIds(Structure.ofModel(weakReference.model)).confidence.metrics, Large: weakReference.clouds.Large.length, Small: weakReference.clouds.Small.length },
            weakMoving: { counts: getSubunitToChainIds(Structure.ofModel(weakMoving.model)).confidence.metrics, Large: weakMoving.clouds.Large.length, Small: weakMoving.clouds.Small.length },
            weakResult: result.status,
            partialDirections,
            baseline: report(fitTransform(baseline)),
            rna: { pairCount: rna.pairCount, ...report(fitTransform({
                rotmat: rna.alignmentData.rotMat,
                centroid: rna.alignmentData.centroid,
                centroidReference: rna.alignmentData.centroidReference,
            })) },
            protein: { Large: protein.clouds.Large.length, Small: protein.clouds.Small.length, rna: proteinRna },
        })}\n`);
        expect(result.status).toBe('unfitted');
        expect(partialDirections.largeToSmall.status).toBe('unavailable');
        expect(partialDirections.smallStartToEnd.status).toBe('measured');
        expect(proteinRna.status).toBe('unfitted');
        for (const [reference, moving] of [
            [weakReference, protein], [whole, weakReference], [weakReference, whole],
            [whole, protein], [protein, whole],
        ]) {
            const fit = shapeOrientation(reference.clouds, moving.clouds);
            expect(fit.status).toBe('unfitted');
            expect(hypotheticalScreen(reference.clouds, moving.clouds, fit).outcome).toBe('abstain');
        }
    }, 120000);

    it('evaluates a cross-species shape fit using sequence-aligned 18S and 28S phosphorus landmarks', async () => {
        const reference = await loadFixture('4ug0.cif');
        const moving = await loadFixture('6xu8.cif');
        const result = shapeOrientation(reference.clouds, moving.clouds);
        expect(result.status).toBe('fitted');
        if (result.status !== 'fitted') throw new Error('Cross-species shape orientation unavailable');
        const rna18 = crossSpeciesRnaPairs(reference.phosphorus, moving.phosphorus, 'S2', 'B2');
        const rna28 = crossSpeciesRnaPairs(reference.phosphorus, moving.phosphorus, 'L5', 'A5');
        expect(rna18.matched.length).toBeGreaterThan(500);
        expect(rna28.matched.length).toBeGreaterThan(500);
        const baseline = alignDatasetsGeneral(moving.phosphorus, reference.phosphorus, () => true);
        const rna = fitExperimentalInitialAlignment(reference.model, moving.model);
        const metrics = (transform: Transform) => ({
            rna18: rmsd(rna18.matched, transform),
            rna28: rmsd(rna28.matched, transform),
            directions: directedLandmarks(rna18.matched, rna28.matched, transform),
        });
        logTestDiagnostic(`[Subunit orientation experiment 4ug0/6xu8] ${JSON.stringify({
            reference: { Large: reference.clouds.Large.length, Small: reference.clouds.Small.length },
            moving: { Large: moving.clouds.Large.length, Small: moving.clouds.Small.length },
            landmarks: {
                rna18: { pairs: rna18.matched.length, identity: rna18.identity, reference: rna18.referenceCount, moving: rna18.movingCount },
                rna28: { pairs: rna28.matched.length, identity: rna28.identity, reference: rna28.referenceCount, moving: rna28.movingCount },
            },
            shapeScore: Math.sqrt(result.best.score),
            nextShapeScore: Math.sqrt(result.second.score),
            distinctShapeScore: Math.sqrt(result.distinct.score),
            signals: orientationSignals(reference.clouds, moving.clouds, result),
            screen: hypotheticalScreen(reference.clouds, moving.clouds, result),
            baseline: metrics(fitTransform(baseline)),
            shape: metrics(result.best.transform),
            rna: rna.status === 'unfitted' ? { status: rna.status, reason: rna.reason } : {
                status: rna.status,
                ...('rotMat' in rna.alignmentData ? metrics(fitTransform({
                    rotmat: rna.alignmentData.rotMat,
                    centroid: rna.alignmentData.centroid,
                    centroidReference: rna.alignmentData.centroidReference,
                })) : {}),
            },
        })}\n`);
        expect(hypotheticalScreen(reference.clouds, moving.clouds, result).outcome).toBe('candidate for review');
    }, 120000);
});
