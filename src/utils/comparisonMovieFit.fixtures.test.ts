import fs from 'node:fs';
import path from 'node:path';
import { CIF } from 'molstar/lib/mol-io/reader/cif';
import { trajectoryFromMmCIF } from 'molstar/lib/mol-model-formats/structure/mmcif';
import { Structure } from 'molstar/lib/mol-model/structure';
import { extractMovieResidueAtoms, fitMovieResiduePairs, fitMovieResidues, fitSelectedMovieResidues } from './comparisonMovieFit';
import { getResidueInfo } from './residue';
import { alignDatasetUsingChains } from 'molstar/lib/extensions/ribocode/utils/geometry';
import { Vec3 } from 'molstar/lib/mol-math/linear-algebra';

async function loadStructure(filename: string): Promise<Structure> {
    const data = fs.readFileSync(path.resolve('data/input', filename), 'utf8');
    const cif = await CIF.parseText(data).run();
    if (cif.isError) throw new Error(cif.message);
    const trajectory = await trajectoryFromMmCIF(cif.result.blocks[0]).run();
    return Structure.ofModel(trajectory.representative);
}

describe('movie residue correspondence on 6XU6 and 6xu8', () => {
    it('fits CU then CP using explicit pairs and rejects mismatched CU identities', async () => {
        const [reference, moving] = await Promise.all([loadStructure('6XU6.cif'), loadStructure('6xu8.cif')]);
        const referenceCU = extractMovieResidueAtoms(reference, 'CU', ['194']);
        const movingCU = extractMovieResidueAtoms(moving, 'CU', ['194']);
        expect(new Set(referenceCU.atoms.map(atom => atom.component))).toEqual(new Set(['PHE']));
        expect(new Set(movingCU.atoms.map(atom => atom.component))).toEqual(new Set(['THR']));
        expect(() => fitMovieResidues(referenceCU.atoms, movingCU.atoms)).toThrow('At least three');
        expect(referenceCU.unknownInsertion).toBe(true);
        expect(movingCU.unknownInsertion).toBe(true);

        const cuPairs = [
            { referenceId: '194', movingId: '193' },
            { referenceId: '196', movingId: '195' },
            { referenceId: '197', movingId: '196' },
        ];
        const cuReference = extractMovieResidueAtoms(reference, 'CU', cuPairs.map(pair => pair.referenceId));
        const cuMoving = extractMovieResidueAtoms(moving, 'CU', cuPairs.map(pair => pair.movingId));
        const cuFit = fitMovieResiduePairs(cuReference.atoms, cuMoving.atoms, cuPairs);
        expect(cuFit.matchedAtoms).toBeGreaterThanOrEqual(10);
        expect(Number.isFinite(cuFit.rmsd)).toBe(true);

        const ids = ['2', '3', '4'];
        const referenceCP = extractMovieResidueAtoms(reference, 'CP', ids);
        const movingCP = extractMovieResidueAtoms(moving, 'CP', ids);
        const cpFit = fitMovieResiduePairs(referenceCP.atoms, movingCP.atoms,
            ids.map(id => ({ referenceId: id, movingId: id })));
        expect(cpFit.matchedAtoms).toBeGreaterThanOrEqual(10);
        expect(Number.isFinite(cpFit.rmsd)).toBe(true);
        expect(cuFit.transform.some((value, i) => Math.abs(value - cpFit.transform[i]) > 0.01)).toBe(true);

        for (const chain of ['CU', 'CP']) {
            const refIds = [...getResidueInfo(reference, chain).residueLabels.keys()];
            const movIds = [...getResidueInfo(moving, chain).residueLabels.keys()];
            const refAtoms = extractMovieResidueAtoms(reference, chain, refIds).atoms;
            const movAtoms = extractMovieResidueAtoms(moving, chain, movIds).atoms;
            const allRef = refAtoms.map(atom => atom.position);
            const allMov = movAtoms.map(atom => atom.position);
            const coord = (positions: Vec3[], axis: number) => positions.map(p => p[axis]);
            const existing = alignDatasetUsingChains({ C: true },
                'selected', allMov.map(() => 'C'), allMov.map(() => 'selected'), coord(allMov, 0), coord(allMov, 1), coord(allMov, 2),
                'selected', allRef.map(() => 'C'), allRef.map(() => 'selected'), coord(allRef, 0), coord(allRef, 1), coord(allRef, 2));
            const fitted = fitSelectedMovieResidues(refAtoms, movAtoms);
            expect(fitted.matchedAtoms).toBe(Math.min(refAtoms.length, movAtoms.length));
            expect(fitted.matchedAtoms).toBeGreaterThan(100);
            for (const i of [0, Math.floor(fitted.matchedAtoms / 2), fitted.matchedAtoms - 1]) {
                const actual = Vec3.transformMat4(Vec3(), movAtoms[i].position, fitted.transform);
                expect(actual[0]).toBeCloseTo(existing.alignedX[i], 4);
                expect(actual[1]).toBeCloseTo(existing.alignedY[i], 4);
                expect(actual[2]).toBeCloseTo(existing.alignedZ[i], 4);
            }
        }
    }, 120000);
});
