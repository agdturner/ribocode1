import { describe, expect, it, vi } from 'vitest';

const getResidueInfoMock = vi.fn();

vi.mock('./residue', () => ({
    getResidueInfo: (...args: unknown[]) => getResidueInfoMock(...args),
}));

import { inferPlaceProxySelection } from './placeGeometry';

describe('inferPlaceProxySelection', () => {
    it('returns geometric residue groups for tunnel/path places', () => {
        const structure = {
            model: {
                atomicConformation: {
                    x: [0, 1, 2, 3, 10, 11, 12, 13],
                    y: [0, 0, 0, 0, 0, 0, 0, 0],
                    z: [0, 0, 0, 0, 0, 0, 0, 0],
                },
            },
            units: [{ kind: 0 }],
        };

        getResidueInfoMock.mockImplementation((_structure: unknown, chainId: string) => {
            if (chainId === 'A') {
                return {
                    residueLabels: new Map([
                        ['10', { insCode: '' } as any],
                        ['11', { insCode: '' } as any],
                    ]),
                    residueToAtomIds: {
                        '10': ['0', '1'],
                        '11': ['2', '3'],
                    },
                };
            }
            if (chainId === 'B') {
                return {
                    residueLabels: new Map([
                        ['20', { insCode: '' } as any],
                        ['21', { insCode: '' } as any],
                    ]),
                    residueToAtomIds: {
                        '20': ['4', '5'],
                        '21': ['6', '7'],
                    },
                };
            }
            return { residueLabels: new Map(), residueToAtomIds: {} };
        });

        const proxy = inferPlaceProxySelection(structure, 'polypeptide-exit-tunnel', ['A', 'B']);
        expect(proxy).not.toBeNull();
        expect(proxy?.residueGroups).toHaveLength(2);
        expect(proxy?.residueGroups.map(group => group.chainId)).toEqual(['A', 'B']);
        expect(proxy?.evidence).toContain('Sampled centerline proxy selected');
    });

    it('returns null for non-geometric places', () => {
        const proxy = inferPlaceProxySelection({}, 'a-site', ['A']);
        expect(proxy).toBeNull();
    });
});
