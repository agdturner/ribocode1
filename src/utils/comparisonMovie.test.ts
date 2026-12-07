import { Camera } from 'molstar/lib/mol-canvas3d/camera';
import { Vec3 } from 'molstar/lib/mol-math/linear-algebra';
import { movieHeader, orbitSnapshot } from './comparisonMovie';

describe('comparison movie orbit', () => {
    const snapshot = {
        ...Camera.createDefaultSnapshot(),
        target: Vec3.create(1, 2, 3),
        position: Vec3.create(1, 2, 13),
        up: Vec3.create(0, 1, 0),
    };

    it('orbits around the target in two perpendicular directions without mutating the starting view', () => {
        const horizontal = orbitSnapshot(snapshot, 'horizontal', 0.25);
        const vertical = orbitSnapshot(snapshot, 'vertical', 0.25);
        for (const [actual, expected] of [[horizontal.position, [11, 2, 3]], [vertical.position, [1, -8, 3]]] as const) {
            expected.forEach((value, i) => expect(actual[i]).toBeCloseTo(value));
        }
        expect(Array.from(snapshot.position)).toEqual([1, 2, 13]);
        expect(Array.from(horizontal.target)).toEqual([1, 2, 3]);
        expect(Vec3.distance(vertical.position, vertical.target)).toBeCloseTo(10);
    });

    it('returns to the original view after one full rotation', () => {
        for (const axis of ['horizontal', 'vertical'] as const) {
            const result = orbitSnapshot(snapshot, axis, 1);
            for (let i = 0; i < 3; i++) {
                expect(result.position[i]).toBeCloseTo(snapshot.position[i]);
                expect(result.up[i]).toBeCloseTo(snapshot.up[i]);
            }
        }
    });

    it('labels movie views by dataset name, falling back to the dataset role', () => {
        expect(movieHeader('6XU6', 'AlignedTo', 'CU')).toBe('6XU6: CU');
        expect(movieHeader(' 6XU8 ', 'Aligned', 'Zooming in: CU')).toBe('6XU8: Zooming in: CU');
        expect(movieHeader('', 'Aligned', 'CU')).toBe('Aligned: CU');
        expect(movieHeader(undefined, 'AlignedTo', '')).toBe('AlignedTo');
    });
});
