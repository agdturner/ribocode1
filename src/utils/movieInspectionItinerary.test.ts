import type { Structure } from 'molstar/lib/mol-model/structure';
import { vi } from 'vitest';
import { buildInspectionItinerary } from './movieInspectionItinerary';
import { CorrespondenceUnavailableError, extractExperimentalAnchors, matchExperimentalChainAnchors, matchExperimentalProteinSequence } from './experimentalMultiChainAlignment';

vi.mock('./experimentalMultiChainAlignment', async importOriginal => ({
    ...await importOriginal<typeof import('./experimentalMultiChainAlignment')>(),
    extractExperimentalAnchors: vi.fn(),
    matchExperimentalChainAnchors: vi.fn(),
    matchExperimentalProteinSequence: vi.fn(),
}));

describe('inspection itinerary', () => {
    const structure = {} as Structure;
    beforeEach(() => {
        vi.mocked(extractExperimentalAnchors).mockReturnValue([]);
        vi.mocked(matchExperimentalChainAnchors).mockReset();
        vi.mocked(matchExperimentalProteinSequence).mockReset();
    });

    it('pairs selected corresponding residues and keeps every other selection unmatched', () => {
        vi.mocked(matchExperimentalChainAnchors).mockReturnValue({
            pairs: [
                { reference: { residueId: '1' }, moving: { residueId: '11' } },
                { reference: { residueId: '2', unknownInsertion: true }, moving: { residueId: '12' } },
                { reference: { residueId: '3' }, moving: { residueId: '13' } },
            ],
            correspondence: 'protein-sequence', sequenceIdentity: 0.75, referenceCount: 3, movingCount: 3,
        } as ReturnType<typeof matchExperimentalChainAnchors>);
        const result = buildInspectionItinerary(structure, structure, 'A', 'B', ['1', '2', '3'], ['11', '12', '14']);
        expect(result.visits).toEqual([
            { reference: '1', moving: '11' }, { reference: '2', moving: '12' }, { reference: '3' },
            { moving: '14' },
        ]);
        expect(result.method).toContain('75.0%');
    });

    it('uses guarded sequence correspondence for unknown insertion codes in residue-key matches', () => {
        const unknownPairs = [{ reference: { residueId: '1', unknownInsertion: true }, moving: { residueId: '11', unknownInsertion: true } }];
        vi.mocked(matchExperimentalChainAnchors).mockReturnValue({
            pairs: unknownPairs, correspondence: 'residue-key', referenceCount: 1, movingCount: 1,
        } as ReturnType<typeof matchExperimentalChainAnchors>);
        vi.mocked(matchExperimentalProteinSequence).mockReturnValue({
            pairs: unknownPairs, correspondence: 'protein-sequence', sequenceIdentity: 1, referenceCount: 1, movingCount: 1,
        } as ReturnType<typeof matchExperimentalProteinSequence>);
        const result = buildInspectionItinerary(structure, structure, 'A', 'B', ['1'], ['11']);
        expect(result.visits).toEqual([{ reference: '1', moving: '11' }]);
        expect(result.method).toContain('Protein sequence');
    });

    it('keeps unknown insertions unmatched when guarded sequence correspondence is unavailable', () => {
        vi.mocked(matchExperimentalChainAnchors).mockReturnValue({
            pairs: [
                { reference: { residueId: '1' }, moving: { residueId: '11' } },
                { reference: { residueId: '2', unknownInsertion: true }, moving: { residueId: '12' } },
            ],
            correspondence: 'residue-key', referenceCount: 2, movingCount: 2,
        } as ReturnType<typeof matchExperimentalChainAnchors>);
        vi.mocked(matchExperimentalProteinSequence).mockImplementation(() => { throw new CorrespondenceUnavailableError('ambiguous sequence'); });
        const result = buildInspectionItinerary(structure, structure, 'A', 'B', ['1', '2'], ['11', '12']);
        expect(result.visits).toEqual([{ reference: '1', moving: '11' }, { reference: '2' }, { moving: '12' }]);
        expect(result.method).toContain('ambiguous sequence');
    });

    it('reports unavailable correspondence without silently pairing by number or order', () => {
        vi.mocked(matchExperimentalChainAnchors).mockImplementation(() => { throw new CorrespondenceUnavailableError('ambiguous'); });
        const result = buildInspectionItinerary(structure, structure, 'A', 'B', ['1'], ['1']);
        expect(result.visits).toEqual([{ reference: '1' }, { moving: '1' }]);
        expect(result.method).toContain('ambiguous');
    });

    it('leaves ambiguous duplicate residue identifiers unmatched on both sides', () => {
        vi.mocked(matchExperimentalChainAnchors).mockReturnValue({
            pairs: [
                { reference: { residueId: '1' }, moving: { residueId: '11' } },
                { reference: { residueId: '1' }, moving: { residueId: '12' } },
                { reference: { residueId: '2' }, moving: { residueId: '13' } },
                { reference: { residueId: '3' }, moving: { residueId: '13' } },
            ],
            correspondence: 'residue-key', referenceCount: 4, movingCount: 4,
        } as ReturnType<typeof matchExperimentalChainAnchors>);
        expect(buildInspectionItinerary(structure, structure, 'A', 'B', ['1', '2', '3'], ['11', '12', '13']).visits)
            .toEqual([{ reference: '1' }, { reference: '2' }, { reference: '3' }, { moving: '11' }, { moving: '12' }, { moving: '13' }]);
    });

    it('does not pair a sequence match whose selection identifier represents multiple residues', () => {
        vi.mocked(matchExperimentalChainAnchors).mockReturnValue({
            pairs: [{ reference: { residueId: '1', ambiguousResidueId: true }, moving: { residueId: '11' } }],
            correspondence: 'protein-sequence', sequenceIdentity: 1, referenceCount: 1, movingCount: 1,
        } as ReturnType<typeof matchExperimentalChainAnchors>);
        expect(buildInspectionItinerary(structure, structure, 'A', 'B', ['1'], ['11']).visits)
            .toEqual([{ reference: '1' }, { moving: '11' }]);
    });

    it('keeps residues unmatched when a chain has no usable anchors', () => {
        vi.mocked(extractExperimentalAnchors).mockImplementation(() => { throw new CorrespondenceUnavailableError('no anchors'); });
        const result = buildInspectionItinerary(structure, structure, 'A', 'B', ['1'], ['11']);
        expect(result.visits).toEqual([{ reference: '1' }, { moving: '11' }]);
        expect(result.method).toContain('no anchors');
    });

    it('surfaces unexpected errors and rejects duplicate selections', () => {
        vi.mocked(matchExperimentalChainAnchors).mockImplementation(() => { throw new Error('broken'); });
        expect(() => buildInspectionItinerary(structure, structure, 'A', 'B', ['1'], ['1'])).toThrow('broken');
        expect(() => buildInspectionItinerary(structure, structure, 'A', 'B', ['1', '1'], [])).toThrow('duplicates');
    });
});
