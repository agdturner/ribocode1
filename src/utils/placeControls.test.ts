import { describe, expect, it } from 'vitest';
import { inferRibosomePlaces } from './placeControls';

describe('inferRibosomePlaces', () => {
    it('returns no places for non-ribosome structures', () => {
        const places = inferRibosomePlaces(
            new Map([['A', 'Myosin chain A'], ['B', 'Actin chain B']]),
            new Map([
                ['All', new Set(['A', 'B'])],
                ['Large', new Set()],
                ['Small', new Set()],
                ['Other', new Set(['A', 'B'])],
            ])
        );
        expect(places).toEqual([]);
    });

    it('infers ribosome places from chain labels and subunit assignment', () => {
        const chainLabels = new Map([
            ['L1', 'uL23 | Large ribosomal subunit protein'],
            ['L2', '23S ribosomal RNA'],
            ['TA', 'A-site tRNA-Lys'],
            ['TP', 'P-site tRNA-Met'],
            ['TE', 'E-site tRNA-Gly'],
        ]);
        const places = inferRibosomePlaces(
            chainLabels,
            new Map([
                ['All', new Set(['L1', 'L2', 'TA', 'TP', 'TE'])],
                ['Large', new Set(['L1', 'L2'])],
                ['Small', new Set(['S1'])],
                ['Other', new Set(['TA', 'TP', 'TE'])],
            ])
        );

        const byId = Object.fromEntries(places.map(place => [place.id, place]));
        expect(byId['polypeptide-exit-tunnel'].chainIds).toEqual(['L1', 'L2']);
        expect(byId['trna-path'].chainIds).toEqual(['TA', 'TE', 'TP']);
        expect(byId['a-site'].chainIds).toEqual(['TA']);
        expect(byId['p-site'].chainIds).toEqual(['TP']);
        expect(byId['e-site'].chainIds).toEqual(['TE']);
        expect(byId['a-site'].strategy).toBe('label-heuristic');
        expect(byId['a-site'].confidence).toBe('medium');
        expect(byId['a-site'].evidence[0]).toContain('Matched A-site label cues');
    });
});
