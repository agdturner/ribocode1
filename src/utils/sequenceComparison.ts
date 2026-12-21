import { align } from 'molstar/lib/mol-model/sequence/alignment/alignment';
import type { Structure } from 'molstar/lib/mol-model/structure';
import { extractExperimentalAnchors, type ExperimentalAnchor } from './experimentalMultiChainAlignment';

export interface SequenceColumn {
    reference?: ExperimentalAnchor;
    moving?: ExperimentalAnchor;
    kind: 'match' | 'substitution' | 'gap' | 'unknown';
}

export interface SequenceComparison {
    columns: SequenceColumn[];
    matches: number;
    aligned: number;
    referenceCount: number;
    movingCount: number;
    ambiguous: boolean;
    missingPositions: [number, number];
}

export function compareProteinSequences(reference: Structure, moving: Structure, referenceChain: string, movingChain: string): SequenceComparison {
    const prepare = (structure: Structure, chain: string) => {
        const anchors = extractExperimentalAnchors(structure, chain).filter(anchor => anchor.type === 'CA');
        if (!anchors.length || anchors.some(anchor => !anchor.proteinCode || !Number.isInteger(anchor.sequenceIndex) || anchor.sequenceIndex! <= 0)) {
            throw new Error(`Chain ${chain} needs observed protein C-alpha residues with sequence positions.`);
        }
        anchors.sort((a, b) => a.sequenceIndex! - b.sequenceIndex!);
        if (anchors.some((anchor, index) => index > 0 && anchor.sequenceIndex === anchors[index - 1].sequenceIndex)) {
            throw new Error(`Chain ${chain} has ambiguous or duplicate sequence positions.`);
        }
        return anchors;
    };
    const left = prepare(reference, referenceChain);
    const right = prepare(moving, movingChain);
    if ((left.length + 1) * (right.length + 1) > 2_000_000) throw new Error('Sequence comparison exceeds the 2,000,000-cell limit.');
    const trace = (reverse: boolean) => {
        const a = reverse ? [...left].reverse() : left;
        const b = reverse ? [...right].reverse() : right;
        const result = align(a.map(anchor => anchor.proteinCode!), b.map(anchor => anchor.proteinCode!), { substMatrix: 'blosum62' });
        let ai = 0, bi = 0;
        const columns: SequenceColumn[] = [];
        for (let i = 0; i < result.aliA.length; i++) {
            const reference = result.aliA[i] === '-' ? undefined : a[ai++];
            const moving = result.aliB[i] === '-' ? undefined : b[bi++];
            const kind = !reference || !moving ? 'gap'
                : reference.proteinCode === 'X' || moving.proteinCode === 'X' ? 'unknown'
                    : reference.proteinCode === moving.proteinCode ? 'match' : 'substitution';
            columns.push({ reference, moving, kind });
        }
        if (ai !== a.length || bi !== b.length) throw new Error('Sequence alignment did not cover both input sequences.');
        return reverse ? columns.reverse() : columns;
    };
    const columns = trace(false);
    const reverse = trace(true);
    const key = (column: SequenceColumn) => `${column.reference?.sequenceIndex ?? '-'}:${column.moving?.sequenceIndex ?? '-'}`;
    const ambiguous = columns.map(key).join(',') !== reverse.map(key).join(',');
    const missing = (anchors: ExperimentalAnchor[]) => anchors.reduce((sum, anchor, index) =>
        index ? sum + Math.max(0, anchor.sequenceIndex! - anchors[index - 1].sequenceIndex! - 1) : sum, 0);
    return {
        columns, matches: columns.filter(column => column.kind === 'match').length,
        aligned: columns.filter(column => column.reference && column.moving).length,
        referenceCount: left.length, movingCount: right.length, ambiguous,
        missingPositions: [missing(left), missing(right)],
    };
}

export function matchingStretches(columns: SequenceColumn[]): Array<{ start: number; end: number }> {
    const stretches: Array<{ start: number; end: number }> = [];
    for (let index = 0; index < columns.length; index++) {
        const current = columns[index], previous = columns[index - 1];
        if (current.kind !== 'match') continue;
        if (previous?.kind === 'match' && current.reference!.sequenceIndex === previous.reference!.sequenceIndex! + 1
            && current.moving!.sequenceIndex === previous.moving!.sequenceIndex! + 1) stretches[stretches.length - 1].end = index + 1;
        else stretches.push({ start: index, end: index + 1 });
    }
    return stretches;
}
