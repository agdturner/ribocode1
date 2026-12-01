/**
 * Test suite for getSubunitToChainIds utility.
 * 
 * Copyright (c) 2024-now Ribocode contributors, licensed under MIT, See LICENSE file for more info.
 * 
 * @author Andy Turner
 * @version 1.0.0
 * @lastModified 2026-04-24
 * @see https://github.com/ribocode-slola/ribocode1
 */
import { vi } from 'vitest';
import { getSubunitToChainIds, RibosomeSubunitType } from './subunit';

describe('getSubunitToChainIds', () => {
    let originalWarn: any;
    let originalLog: any;
    beforeAll(() => {
        originalWarn = console.warn;
        originalLog = console.log;
        console.warn = vi.fn();
        console.log = vi.fn();
    });
    afterAll(() => {
        console.warn = originalWarn;
        console.log = originalLog;
    });

    it('returns empty sets and warns if no units', () => {
        const structure = { units: [] };
        const result = getSubunitToChainIds(structure as any);
        for (const type of ['All', 'Large', 'Small', 'Other'] as RibosomeSubunitType[]) {
            expect(result.subunitToChainIds.get(type)).toBeDefined();
            expect(result.subunitToChainIds.get(type)?.size).toBe(0);
        }
        expect(console.warn).toHaveBeenCalledWith('No units found in structure.');
    });

    it('classifies chain IDs into subunits', () => {
        const structure = {
            units: [
                {
                    model: {
                        atomicHierarchy: {
                            chains: {
                                auth_asym_id: { value: (i: number) => ['LA', 'SB', 'CX', 'QZ'][i] },
                                _rowCount: 4
                            },
                        },
                        sourceData: {
                            data: {
                                db: {
                                    entity: {
                                        _rowCount: 0,
                                    },
                                },
                            },
                        }
                    }
                }
            ]
        };
        const result = getSubunitToChainIds(structure as any);
        expect(result.subunitToChainIds.get('Large')).toEqual(new Set(['LA']));
        expect(result.subunitToChainIds.get('Small')).toEqual(new Set(['SB']));
        expect(result.subunitToChainIds.get('Other')).toEqual(new Set(['CX', 'QZ']));
        expect(result.confidence.level).toBe('medium');
        expect(console.log).toHaveBeenCalledWith('[Subunit Debug] Final subunitToChainIds:', expect.any(Map));
    });

    it('prioritizes explicit L/S-prefixed chains when present', () => {
        const structure = {
            units: [
                {
                    model: {
                        atomicHierarchy: {
                            chains: {
                                auth_asym_id: { value: (i: number) => ['L1', 'S1', 'A', 'C', 'X1'][i] },
                                _rowCount: 5
                            }
                        }
                    }
                }
            ]
        };

        const result = getSubunitToChainIds(structure as any);
        expect(result.subunitToChainIds.get('Large')).toEqual(new Set(['L1']));
        expect(result.subunitToChainIds.get('Small')).toEqual(new Set(['S1']));
        expect(result.subunitToChainIds.get('Other')).toEqual(new Set(['A', 'C', 'X1']));
    });

    it('uses A/C fallback only when no explicit L/S chains exist', () => {
        const structure = {
            units: [
                {
                    model: {
                        atomicHierarchy: {
                            chains: {
                                auth_asym_id: { value: (i: number) => ['A', 'C', 'QZ'][i] },
                                _rowCount: 3
                            }
                        }
                    }
                }
            ]
        };

        const result = getSubunitToChainIds(structure as any);
        expect(result.subunitToChainIds.get('Large')).toEqual(new Set(['A']));
        expect(result.subunitToChainIds.get('Small')).toEqual(new Set(['C']));
        expect(result.subunitToChainIds.get('Other')).toEqual(new Set(['QZ']));
        expect(result.confidence.level).toBe('medium');
    });

    it('prefers entity description metadata over chain-prefix heuristics when available', () => {
        const structure = {
            units: [
                {
                    model: {
                        atomicHierarchy: {
                            chains: {
                                _rowCount: 3,
                                auth_asym_id: { value: (i: number) => ['A', 'C', 'X1'][i] },
                                label_asym_id: { value: (i: number) => ['A', 'C', 'X1'][i] },
                                label_entity_id: { value: (i: number) => ['1', '2', '3'][i] },
                            },
                        },
                        sourceData: {
                            data: {
                                db: {
                                    entity: {
                                        _rowCount: 3,
                                        id: { value: (i: number) => ['1', '2', '3'][i] },
                                        pdbx_description: { value: (i: number) => [
                                            '50S ribosomal protein L22',
                                            '30S ribosomal protein S2',
                                            'ATPase accessory protein',
                                        ][i] },
                                    },
                                },
                            },
                        },
                    },
                },
            ],
        };

        const result = getSubunitToChainIds(structure as any);
        expect(result.subunitToChainIds.get('Large')).toEqual(new Set(['A']));
        expect(result.subunitToChainIds.get('Small')).toEqual(new Set(['C']));
        expect(result.subunitToChainIds.get('Other')).toEqual(new Set(['X1']));
        expect(result.confidence.level).toBe('high');
        expect(result.confidence.metrics.descriptionClassifiedCount).toBe(2);
    });

    it('marks mixed sparse L/S datasets as low confidence', () => {
        const structure = {
            units: [
                {
                    model: {
                        atomicHierarchy: {
                            chains: {
                                _rowCount: 6,
                                auth_asym_id: { value: (i: number) => ['L', 'S', 'A', 'B', 'X', 'Y'][i] },
                                label_asym_id: { value: (i: number) => ['L', 'S', 'A', 'B', 'X', 'Y'][i] },
                            },
                        },
                        sourceData: {
                            data: {
                                db: {
                                    entity: {
                                        _rowCount: 0,
                                    },
                                },
                            },
                        },
                    },
                },
            ],
        };

        const result = getSubunitToChainIds(structure as any);
        expect(result.subunitToChainIds.get('Large')).toEqual(new Set(['L']));
        expect(result.subunitToChainIds.get('Small')).toEqual(new Set(['S']));
        expect(result.subunitToChainIds.get('Other')).toEqual(new Set(['A', 'B', 'X', 'Y']));
        expect(result.confidence.level).toBe('low');
        expect(result.confidence.metrics.otherCount).toBe(4);
    });
});
