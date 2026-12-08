import { Mat4, Vec3 } from 'molstar/lib/mol-math/linear-algebra';
import { fitMovieResiduePairs, fitMovieResidues, interpolateMovieTransform, type MovieFitAtom } from './comparisonMovieFit';

function atom(name: string, x: number, y: number, z: number, residueId = '1'): MovieFitAtom {
    return { residueId, component: 'ALA', atomName: name, position: Vec3.create(x, y, z) };
}

describe('movie residue fit', () => {
    const reference = [atom('N', 0, 0, 0), atom('CA', 1, 0, 0), atom('C', 0, 1, 0), atom('O', 0, 0, 1)];

    it('matches by residue and atom identity rather than input order and returns a rigid transform', () => {
        const moving = [
            atom('C', 2, 4, 4), atom('N', 3, 4, 4),
            atom('O', 3, 4, 5), atom('CA', 3, 5, 4),
        ];
        const result = fitMovieResidues(reference, moving);
        expect(result.matchedAtoms).toBe(4);
        expect(result.rmsd).toBeLessThan(1e-5);
        for (const item of moving) {
            const expected = reference.find(other => other.atomName === item.atomName)!;
            const actual = Vec3.transformMat4(Vec3(), item.position, result.transform);
            expect(Vec3.distance(actual, expected.position)).toBeLessThan(1e-5);
        }
    });

    it('reports unmatched atoms and rejects ambiguous or insufficient correspondences', () => {
        const moving = [...reference.slice(0, 3), atom('CB', 2, 2, 2)];
        const fit = fitMovieResidues(reference, moving);
        expect([fit.matchedAtoms, fit.referenceAtoms, fit.movingAtoms]).toEqual([3, 4, 4]);
        expect(() => fitMovieResidues(reference, [...reference, reference[0]])).toThrow('ambiguous');
        expect(() => fitMovieResidues(reference, reference.map(a => ({ ...a, residueId: '2' })))).toThrow('At least three');
        expect(() => fitMovieResidues(reference, reference.map(a => ({ ...a, component: 'GLY' })))).toThrow('At least three');
        expect(() => fitMovieResidues(reference, reference.map(a => ({ ...a, position: Vec3.zero() })))).toThrow('collinear or coincident');
    });

    it('rejects invalid coordinates', () => {
        expect(() => fitMovieResidues(reference, [atom('N', NaN, 0, 0)])).toThrow('non-finite');
        expect(() => fitMovieResidues(reference, [{ ...reference[0], residueId: '?' }])).toThrow('missing');
    });

    it('matches explicitly paired residue IDs without allowing duplicates or omitted residues', () => {
        const moving = reference.map(item => ({ ...item, residueId: '23' }));
        const pairs = [{ referenceId: '1', movingId: '23' }];
        expect(fitMovieResiduePairs(reference, moving, pairs).matchedAtoms).toBe(4);
        expect(() => fitMovieResiduePairs(reference, moving, [...pairs, ...pairs])).toThrow('distinct');
        expect(() => fitMovieResiduePairs(reference, moving, [{ referenceId: '2', movingId: '23' }])).toThrow('cover exactly');
        expect(() => fitMovieResiduePairs(reference, moving, [])).toThrow('at least one');
        expect(() => fitMovieResiduePairs(reference, moving.map(item => ({ ...item, component: 'GLY' })), pairs)).toThrow('component');
    });
});

describe('movie rigid transition', () => {
    it('interpolates rotation and translation while preserving distances and endpoints', () => {
        const from = Mat4.identity();
        const to = Mat4.fromRotation(Mat4(), Math.PI, Vec3.create(0, 0, 1));
        Mat4.setTranslation(to, Vec3.create(4, 2, 0));
        const middle = interpolateMovieTransform(from, to, 0.5);
        const origin = Vec3.transformMat4(Vec3(), Vec3.zero(), middle);
        const point = Vec3.transformMat4(Vec3(), Vec3.create(1, 0, 0), middle);
        expect(origin[0]).toBeCloseTo(2);
        expect(origin[1]).toBeCloseTo(1);
        expect(Vec3.distance(origin, point)).toBeCloseTo(1);
        expect(Mat4.areEqual(interpolateMovieTransform(from, to, 0), from, 1e-6)).toBe(true);
        expect(Mat4.areEqual(interpolateMovieTransform(from, to, 1), to, 1e-6)).toBe(true);
    });
});
