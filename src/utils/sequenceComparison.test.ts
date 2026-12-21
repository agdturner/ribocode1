import type { Structure } from 'molstar/lib/mol-model/structure';
import { vi } from 'vitest';
import { compareProteinSequences, matchingStretches, type SequenceColumn } from './sequenceComparison';
import { extractExperimentalAnchors, type ExperimentalAnchor } from './experimentalMultiChainAlignment';

vi.mock('./experimentalMultiChainAlignment', () => ({ extractExperimentalAnchors: vi.fn() }));

const anchors = (sequence: string): ExperimentalAnchor[] => [...sequence].map((proteinCode, index) => ({
    x: index, y: 0, z: 0, type: 'CA', key: String(index),
    sequenceIndex: index + 1, residueId: String(index + 1), proteinCode,
}));

describe('protein sequence comparison', () => {
    const structure = {} as Structure;
    beforeEach(() => vi.mocked(extractExperimentalAnchors).mockReset());

    it('shows matches, substitutions and gaps without discarding residues', () => {
        vi.mocked(extractExperimentalAnchors).mockReturnValueOnce(anchors('ACDEFGHIKLMN'))
            .mockReturnValueOnce(anchors('ACDEYGHIKLMNP'));
        const result = compareProteinSequences(structure, structure, 'A', 'B');
        expect(result.referenceCount).toBe(12);
        expect(result.movingCount).toBe(13);
        expect(result.columns.filter(column => column.kind === 'substitution')).toHaveLength(1);
        expect(result.columns.filter(column => column.kind === 'gap')).toHaveLength(1);
        expect(result.matches).toBe(11);
        expect(result.aligned).toBe(12);
    });

    it('rejects ambiguous positions and unsupported chains', () => {
        vi.mocked(extractExperimentalAnchors).mockReturnValueOnce([{ ...anchors('A')[0], proteinCode: undefined }]);
        expect(() => compareProteinSequences(structure, structure, 'A', 'B')).toThrow('observed protein');
        const duplicate = anchors('AA').map(anchor => ({ ...anchor, sequenceIndex: 1 }));
        vi.mocked(extractExperimentalAnchors).mockReturnValueOnce(duplicate);
        expect(() => compareProteinSequences(structure, structure, 'A', 'B')).toThrow('duplicate sequence positions');
    });

    it('splits matching stretches across unobserved sequence positions', () => {
        const left = anchors('AAAA');
        const right = anchors('AAAA');
        left[2].sequenceIndex = 5;
        left[3].sequenceIndex = 6;
        const columns: SequenceColumn[] = left.map((reference, index) => ({ reference, moving: right[index], kind: 'match' }));
        expect(matchingStretches(columns)).toEqual([{ start: 0, end: 2 }, { start: 2, end: 4 }]);
    });

    it('marks unknown residues and counts internal missing positions', () => {
        const left = anchors('AXA');
        left[2].sequenceIndex = 5;
        vi.mocked(extractExperimentalAnchors).mockReturnValueOnce(left).mockReturnValueOnce(anchors('AXA'));
        const result = compareProteinSequences(structure, structure, 'A', 'B');
        expect(result.columns.map(column => column.kind)).toEqual(['match', 'unknown', 'match']);
        expect(result.missingPositions).toEqual([2, 0]);
    });

    it('rejects alignments exceeding the matrix size limit', () => {
        vi.mocked(extractExperimentalAnchors).mockReturnValueOnce(anchors('A'.repeat(1500)))
            .mockReturnValueOnce(anchors('A'.repeat(1500)));
        expect(() => compareProteinSequences(structure, structure, 'A', 'B')).toThrow('2,000,000-cell limit');
    });
});
