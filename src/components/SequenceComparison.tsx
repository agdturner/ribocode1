import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { PluginUIContext } from 'molstar/lib/mol-plugin-ui/context';
import type { ChainSelection } from '../hooks/useChainSelections';
import { compareProteinSequences, matchingStretches, type SequenceColumn } from '../utils/sequenceComparison';
import { SequenceComparisonHighlight } from '../utils/sequenceComparisonHighlight';

interface Props {
    viewerA: PluginUIContext | null;
    viewerB: PluginUIContext | null;
    referenceRef: string | null;
    movingRef: string | null;
    reference: ChainSelection[];
    moving: ChainSelection[];
    disabled: boolean;
}

function residueLabel(column: SequenceColumn, side: 'reference' | 'moving') {
    const residue = column[side];
    return residue ? `${residue.proteinCode ?? '?'} ${residue.residueId ?? `(sequence ${residue.sequenceIndex})`}` : 'gap';
}

export default function SequenceComparison(props: Props) {
    const [slot, setSlot] = useState(0);
    const left = props.reference[slot]?.chainId ?? '';
    const right = props.moving[slot]?.chainId ?? '';
    const key = JSON.stringify([slot, left, right, props.referenceRef, props.movingRef]);
    return <section aria-label="Compare sequences">
        <h3>Compare sequences</h3>
        <label>Chain selection slot{' '}
            <select value={slot} disabled={props.disabled}
                onChange={event => setSlot(Number(event.target.value))}>
                {Array.from({ length: Math.max(props.reference.length, props.moving.length) }, (_, index) =>
                    <option key={index} value={index}>Select {index + 1}: {props.reference[index]?.chainId || '—'} / {props.moving[index]?.chainId || '—'}</option>)}
            </select>
        </label>
        <SequencePair key={key} {...props} left={left} right={right} />
    </section>;
}

function SequencePair({ viewerA, viewerB, referenceRef, movingRef, left, right, disabled }: Props & { left: string; right: string }) {
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [active, setActive] = useState<number | null>(null);
    const current = useRef<SequenceComparisonHighlight | null>(null);
    const pending = useRef<Promise<void>>(Promise.resolve());
    const mounted = useRef(true);
    useEffect(() => {
        mounted.current = true;
        return () => {
            mounted.current = false;
            void pending.current.then(async () => {
                if (current.current) await current.current.dispose();
            }).catch(error => console.error('Failed to remove sequence comparison highlight:', error));
        };
    }, []);
    const result = useMemo(() => {
        if (!viewerA || !viewerB || !referenceRef || !movingRef || !left || !right) return { error: 'Select a chain in the same slot for each dataset.' };
        try {
            const structure = (viewer: PluginUIContext, ref: string) => {
                const entry = viewer.managers.structure.hierarchy.current.structures.find(item => item.cell.transform.ref === ref);
                const data = entry?.transform?.cell.obj?.data ?? entry?.cell.obj?.data;
                if (!data) throw new Error('The comparison dataset is unavailable.');
                return data;
            };
            const comparison = compareProteinSequences(structure(viewerA, referenceRef), structure(viewerB, movingRef), left, right);
            return { comparison, stretches: matchingStretches(comparison.columns) };
        } catch (error) {
            return { error: error instanceof Error ? error.message : String(error) };
        }
    }, [viewerA, viewerB, referenceRef, movingRef, left, right]);

    const changeHighlight = (index: number | null) => {
        if (!viewerA || !viewerB || !referenceRef || !movingRef || !result.comparison || !result.stretches) return;
        const comparison = result.comparison;
        const stretch = index === null ? undefined : result.stretches[index];
        setBusy(true);
        setError('');
        const task = async () => {
            if (current.current) {
                await current.current.dispose();
                current.current = null;
            }
            if (!stretch || !mounted.current) return;
            const selected = comparison.columns.slice(stretch.start, stretch.end);
            const highlight = new SequenceComparisonHighlight();
            current.current = highlight;
            await highlight.add(viewerA, referenceRef, left, selected.map(column => column.reference!.residueId!));
            if (!mounted.current) return;
            await highlight.add(viewerB, movingRef, right, selected.map(column => column.moving!.residueId!));
        };
        pending.current = task().then(() => {
            if (mounted.current) setActive(index);
        }).catch(async cause => {
            let message = cause instanceof Error ? cause.message : String(cause);
            try {
                if (current.current) await current.current.dispose();
                current.current = null;
            } catch (cleanup) {
                message += ` Cleanup failed: ${cleanup instanceof Error ? cleanup.message : String(cleanup)}`;
            }
            console.error('Sequence comparison highlight failed:', message, cause);
            if (mounted.current) { setError(message); setActive(null); }
        }).finally(() => { if (mounted.current) setBusy(false); });
    };
    if (!result.comparison || !result.stretches) return <p role="status">{result.error}</p>;
    const { comparison, stretches } = result;
    const weak = comparison.matches < 10 || comparison.matches * 2 < comparison.aligned
        || comparison.matches * 2 < comparison.referenceCount || comparison.matches * 2 < comparison.movingCount;
    const previousPosition: { reference?: number; moving?: number } = {};
    const discontinuities = comparison.columns.map(column => {
        let missing = false;
        for (const side of ['reference', 'moving'] as const) {
            const position = column[side]?.sequenceIndex;
            if (position === undefined) continue;
            if (previousPosition[side] !== undefined && position > previousPosition[side]! + 1) missing = true;
            previousPosition[side] = position;
        }
        return missing ? '^' : ' ';
    });
    return <>
        <p>Protein residues with observed C-alpha atoms only; missing and terminal unobserved residues are not shown.
            BLOSUM62 sequence alignment is an estimate, not proof of structural equivalence.
            Identity: {comparison.matches}/{comparison.aligned} ({(comparison.aligned ? 100 * comparison.matches / comparison.aligned : 0).toFixed(1)}%).
            Observed: {comparison.referenceCount} / {comparison.movingCount} residues.
            Match coverage: {(100 * comparison.matches / comparison.referenceCount).toFixed(1)}% / {(100 * comparison.matches / comparison.movingCount).toFixed(1)}%.
            Internal sequence positions without an observed C-alpha: {comparison.missingPositions.join(' / ')}.
        </p>
        {comparison.missingPositions.some(count => count > 0) && <p>^ marks a discontinuity in at least one chain’s observed sequence positions; those missing residues are not included in the alignment.</p>}
        {comparison.ambiguous && <p role="alert">Forward and reverse alignments disagree. The displayed alignment is uncertain; highlighting is disabled.</p>}
        {weak && <p role="alert">The alignment has fewer than 10 matches, under 50% identity, or under 50% match coverage on a chain. Highlighting is disabled.</p>}
        <div style={{ overflowX: 'auto' }} aria-label="Sequence alignment">
            {Array.from({ length: Math.ceil(comparison.columns.length / 50) }, (_, block) => {
                const columns = comparison.columns.slice(block * 50, block * 50 + 50);
                const row = (side: 'reference' | 'moving') => columns.map((column, index) =>
                    <span key={index} title={`${left} ${residueLabel(column, 'reference')} / ${right} ${residueLabel(column, 'moving')}: ${column.kind}`}
                        style={{ color: column.kind === 'match' ? '#117333' : column.kind === 'substitution' ? '#9a3e00' : '#555' }}>
                        {column[side]?.proteinCode ?? '-'}
                    </span>);
                const bounds = (side: 'reference' | 'moving') => {
                    const first = columns.find(column => column[side]);
                    const last = [...columns].reverse().find(column => column[side]);
                    return first && last ? `${residueLabel(first, side)}–${residueLabel(last, side)}` : 'gaps';
                };
                return <div key={block}>
                    <div style={{ margin: '0.5em 0', fontFamily: 'monospace', whiteSpace: 'pre' }}>
                        {comparison.missingPositions.some(count => count > 0) && <div>{'          '}{discontinuities.slice(block * 50, block * 50 + 50).join('')}</div>}
                        <div>AlignedTo {row('reference')} {bounds('reference')}</div>
                        <div>{'          '}{columns.map(column => column.kind === 'match' ? '|' : column.kind === 'substitution' ? '.' : column.kind === 'unknown' ? '?' : ' ').join('')}</div>
                        <div>Aligned   {row('moving')} {bounds('moving')}</div>
                        <div>Columns {block * 50 + 1}–{block * 50 + columns.length}</div>
                    </div>
                    <details>
                        <summary>Residue correspondence for columns {block * 50 + 1}–{block * 50 + columns.length}</summary>
                        <ol start={block * 50 + 1}>{columns.map((column, index) =>
                            <li key={index}>{left} {residueLabel(column, 'reference')} / {right} {residueLabel(column, 'moving')}: {column.kind}</li>)}</ol>
                    </details>
                </div>;
            })}
        </div>
        <p>| match; . substitution; - gap; ? unknown residue.</p>
        <h4>Matching stretches</h4>
        <p>Select a stretch to show an independent ball-and-stick highlight in both viewers, using inspection colours.</p>
        <button type="button" disabled={disabled || busy || active === null} onClick={() => changeHighlight(null)}>Clear comparison highlight</button>
        <ol aria-label="Matching stretches">{stretches.map((stretch, index) => {
            const first = comparison.columns[stretch.start], last = comparison.columns[stretch.end - 1];
            const columns = comparison.columns.slice(stretch.start, stretch.end);
            const selectable = columns.every(column => column.reference?.residueId && column.moving?.residueId
                && !column.reference.ambiguousResidueId && !column.moving.ambiguousResidueId);
            return <li key={stretch.start}>
                <button type="button" disabled={disabled || busy || comparison.ambiguous || weak || !selectable}
                    aria-pressed={active === index} onClick={() => changeHighlight(index)}>
                    {stretch.end - stretch.start} residues: {left} {residueLabel(first, 'reference')}–{residueLabel(last, 'reference')} / {right} {residueLabel(first, 'moving')}–{residueLabel(last, 'moving')}
                </button>{!selectable && ' (residue identifiers unavailable or ambiguous)'}
            </li>;
        })}</ol>
        {error && <p role="alert">{error}</p>}
    </>;
}
