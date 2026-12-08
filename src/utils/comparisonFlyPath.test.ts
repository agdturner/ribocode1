import { Camera } from 'molstar/lib/mol-canvas3d/camera';
import { Vec3 } from 'molstar/lib/mol-math/linear-algebra';
import { buildFlyAxis, flyAxisLabel, flyAxisPoint, flySnapshot } from './comparisonFlyPath';
import type { MovieFitAtom } from './comparisonMovieFit';

function atom(residueId: string, atomName: string, x: number, y = 0, z = 0, component = 'ALA'): MovieFitAtom {
    return { residueId, component, atomName, position: Vec3.create(x, y, z) };
}

const hint = { hintView: Vec3.create(0, 0, -1), hintUp: Vec3.create(0, 1, 0) };

/** Residues along x, wiggling in y (wider) and z (narrower), with off-axis side-chain atoms. */
function twistedChain(count: number): MovieFitAtom[] {
    return Array.from({ length: count }, (_, i) => [
        atom(String(i + 1), 'CA', i * 3.8, 4 * Math.sin(i), 1.5 * Math.cos(i)),
        atom(String(i + 1), 'CB', i * 3.8, 40, 40),
    ]).flat();
}

const close = (v: Vec3, expected: number[], digits = 5) => expect(Array.from(v)).toEqual(expected.map(x => expect.closeTo(x, digits)));

describe('fly-along axis track', () => {
    it('fits a straight track through trace atoms from the first towards the last residue', () => {
        const track = buildFlyAxis([{ atoms: twistedChain(21).reverse(), chainId: 'CU' }], hint);
        // Reversed input starts at residue 21, so the track runs towards -x.
        expect(track.start[0]).toBeGreaterThan(track.end[0]);
        expect(track.end[0]).toBeLessThan(10);
        expect(Math.abs(track.start[1]) + Math.abs(track.start[2])).toBeLessThan(2);
        expect(track.elongation).toBeGreaterThan(5);
        expect(track.radius).toBeGreaterThanOrEqual(20);
    });

    it('trims stray residues at the ends of the track', () => {
        const atoms = Array.from({ length: 40 }, (_, i) => atom(String(i + 1), 'CA', i));
        atoms.push(atom('41', 'CA', 200));
        const track = buildFlyAxis([{ atoms, chainId: 'CU' }], hint);
        expect(track.end[0]).toBeLessThan(60);
    });

    it('views the flattest side from the current side, with the track running across the screen', () => {
        const track = buildFlyAxis([{ atoms: twistedChain(21), chainId: 'CU' }], { hintView: Vec3.create(0, 0, 1), hintUp: Vec3.create(0, -1, 0) });
        close(track.view, [0, 0, 1], 1);
        close(track.up, [0, -1, 0], 1);
        expect(Math.abs(Vec3.dot(track.up, Vec3.normalize(Vec3(), Vec3.sub(Vec3(), track.end, track.start))))).toBeLessThan(1e-6);
    });

    it('can borrow another view direction, made perpendicular to the track', () => {
        const track = buildFlyAxis([{ atoms: twistedChain(21), chainId: 'CU' }], { ...hint, view: Vec3.create(1, 1, 0) });
        close(track.view, [0, 1, 0], 1);
    });

    it('reports when the selection has no clear long axis', () => {
        // Evenly spread points on a sphere (Fibonacci lattice).
        const ball = Array.from({ length: 60 }, (_, i) => {
            const z = 1 - (2 * i + 1) / 60;
            const r = Math.sqrt(1 - z * z);
            const angle = i * Math.PI * (3 - Math.sqrt(5));
            return atom(String(i + 1), 'CA', 10 * r * Math.cos(angle), 10 * r * Math.sin(angle), 10 * z);
        });
        expect(buildFlyAxis([{ atoms: ball, chainId: 'CU' }], hint).elongation).toBeLessThan(1.2);
    });

    it('labels the residue nearest each point on the track', () => {
        const atoms = Array.from({ length: 5 }, (_, i) => atom(String(i + 1), 'CA', i * 3.8, 0, 0, i === 4 ? 'GLY' : 'ALA'));
        const track = buildFlyAxis([{ atoms, chainId: 'CU' }], hint);
        expect(flyAxisLabel(track, 0)).toBe('CU ALA 1');
        expect(flyAxisLabel(track, 1)).toBe('CU GLY 5');
        close(flyAxisPoint(track, 0.5), [7.6, 0, 0]);
    });

    it('uses phosphates for nucleic acids and rejects too few residues', () => {
        const rna = [atom('1', 'P', 0, 0, 0, 'G'), atom('1', 'N1', 50, 50), atom('2', 'P', 10, 0, 0, 'C'), atom('2', 'N1', -50, 50)];
        const track = buildFlyAxis([{ atoms: rna, chainId: 'A' }], hint);
        close(track.start, [0.5, 0, 0]);
        expect(() => buildFlyAxis([{ atoms: [atom('1', 'CA', 0)], chainId: 'A' }], hint)).toThrow(/two selected residues/);
        expect(() => buildFlyAxis([{ atoms: [atom('1', 'CA', 0), atom('2', 'CA', 0)], chainId: 'A' }], hint)).toThrow(/coincident/);
    });

    it('shares one track between superposed selections whose residues run in opposite directions', () => {
        const reference = Array.from({ length: 21 }, (_, i) => atom(String(i + 1), 'CA', i * 3.8, 3 * Math.sin(i)));
        // Same region, but residue order runs the other way and numbering is offset.
        const moving = Array.from({ length: 21 }, (_, i) => atom(String(i + 101), 'CA', (20 - i) * 3.8 + 1, 3 * Math.cos(i), 1));
        const sets = [{ atoms: reference, chainId: 'CU' }, { atoms: moving, chainId: 'CU' }];
        const a = buildFlyAxis(sets, hint);
        const b = buildFlyAxis(sets, { ...hint, labelSet: 1 });
        close(b.start, Array.from(a.start));
        close(b.end, Array.from(a.end));
        expect(a.end[0]).toBeGreaterThan(a.start[0]);
        expect(flyAxisLabel(a, 0)).toBe('CU ALA 1');
        expect(flyAxisLabel(b, 0)).toBe('CU ALA 121');
        expect(flyAxisLabel(b, 1)).toBe('CU ALA 101');
    });

    it('tracks a point with a fixed camera offset', () => {
        const start = { ...Camera.createDefaultSnapshot(), target: Vec3.create(1, 2, 3), position: Vec3.create(1, 2, 13), radius: 20 };
        const moved = flySnapshot(start, Vec3.create(5, 5, 5));
        close(moved.position, [5, 5, 15]);
        expect(moved.radius).toBe(20);
    });
});
