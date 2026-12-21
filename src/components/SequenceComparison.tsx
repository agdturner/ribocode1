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
    onAddToMovie: (slot: number, residues: [string[], string[]]) => string;
    onHighlightTaskChange: (delta: number) => void;
}

function residueLabel(column: SequenceColumn, side: 'reference' | 'moving') {
    const residue = column[side];
    return residue ? `${residue.proteinCode ?? '?'} ${residue.residueId ?? `(sequence ${residue.sequenceIndex})`}` : 'gap';
}

function residueDetail(column: SequenceColumn, side: 'reference' | 'moving') {
    const residue = column[side];
    return residue?.residueName ? `${residue.residueName} (${residue.proteinCode ?? '?'}) ${residue.residueId ?? `(sequence ${residue.sequenceIndex})`}` : residueLabel(column, side);
}

function usableId(residue: SequenceColumn['reference']): string | undefined {
    return residue?.residueId && !residue.ambiguousResidueId ? residue.residueId : undefined;
}

export default function SequenceComparison(props: Props) {
    const [slot, setSlot] = useState(0);
    const left = props.reference[slot]?.chainId ?? '';
    const right = props.moving[slot]?.chainId ?? '';
    const key = JSON.stringify([slot, left, right, props.referenceRef, props.movingRef]);
    return <section aria-label="Compare sequences">
        <h3>Compare sequences</h3>
        <label>Chain selection slot{' '}
            <select value={slot} disabled={props.disabled} onChange={event => setSlot(Number(event.target.value))}>
                {Array.from({ length: Math.max(props.reference.length, props.moving.length) }, (_, index) =>
                    <option key={index} value={index}>Select {index + 1}: {props.reference[index]?.chainId || '—'} / {props.moving[index]?.chainId || '—'}</option>)}
            </select>
        </label>
        <SequencePair key={key} {...props} slot={slot} left={left} right={right} />
    </section>;
}

function SequencePair({ viewerA, viewerB, referenceRef, movingRef, left, right, disabled, slot, onAddToMovie, onHighlightTaskChange }: Props & { slot: number; left: string; right: string }) {
    const [selected, setSelected] = useState<Set<number>>(() => new Set());
    const [anchor, setAnchor] = useState<number | null>(null);
    const [focus, setFocus] = useState(0);
    const [error, setError] = useState('');
    const [movieMessage, setMovieMessage] = useState('');
    const current = useRef<SequenceComparisonHighlight | null>(null);
    const pending = useRef<Promise<void>>(Promise.resolve());
    const mounted = useRef(true);
    const revision = useRef(0);
    const buttons = useRef<Array<HTMLButtonElement | null>>([]);
    useEffect(() => {
        mounted.current = true;
        return () => {
            mounted.current = false;
            revision.current++;
            onHighlightTaskChange(1);
            pending.current = pending.current.then(async () => {
                if (current.current) await current.current.dispose();
            }).catch(error => console.error('Failed to remove sequence comparison highlight:', error))
                .finally(() => onHighlightTaskChange(-1));
        };
    }, [onHighlightTaskChange]);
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
    const comparison = result.comparison;
    useEffect(() => {
        if (!comparison || !viewerA || !viewerB || !referenceRef || !movingRef) return;
        const version = ++revision.current;
        const columns = [...selected].sort((a, b) => a - b).map(index => comparison.columns[index]);
        const ids = (side: 'reference' | 'moving') => [...new Set(columns.flatMap(column => {
            const id = usableId(column[side]);
            return id ? [id] : [];
        }))];
        const task = async () => {
            if (version !== revision.current || !mounted.current) return;
            if (current.current) {
                await current.current.dispose();
                current.current = null;
            }
            if (version !== revision.current || !mounted.current) return;
            const leftIds = ids('reference'), rightIds = ids('moving');
            if (!leftIds.length && !rightIds.length) return;
            const highlight = new SequenceComparisonHighlight();
            current.current = highlight;
            if (leftIds.length) await highlight.add(viewerA, referenceRef, left, leftIds);
            if (version !== revision.current || !mounted.current) return;
            if (rightIds.length) await highlight.add(viewerB, movingRef, right, rightIds);
        };
        onHighlightTaskChange(1);
        pending.current = pending.current.then(task).then(() => {
            if (mounted.current && version === revision.current) setError('');
        }).catch(async cause => {
            let message = cause instanceof Error ? cause.message : String(cause);
            try {
                if (current.current) await current.current.dispose();
                current.current = null;
            } catch (cleanup) {
                message += ` Cleanup failed: ${cleanup instanceof Error ? cleanup.message : String(cleanup)}`;
            }
            console.error('Sequence comparison highlight failed:', message, cause);
            if (mounted.current) setError(message);
        }).finally(() => onHighlightTaskChange(-1));
    }, [comparison, selected, viewerA, viewerB, referenceRef, movingRef, left, right, onHighlightTaskChange]);

    if (!comparison || !result.stretches) return <p role="status">{result.error}</p>;
    const { stretches } = result;
    const weak = comparison.matches < 10 || comparison.matches * 2 < comparison.aligned
        || comparison.matches * 2 < comparison.referenceCount || comparison.matches * 2 < comparison.movingCount;
    const toggle = (indices: number[], force?: boolean) => {
        setSelected(previous => {
            const next = new Set(previous);
            const select = force ?? !indices.every(index => previous.has(index));
            indices.forEach(index => select ? next.add(index) : next.delete(index));
            return next;
        });
        setMovieMessage('');
    };
    const selectColumn = (index: number, shift: boolean) => {
        if (shift && anchor !== null) {
            const start = Math.min(anchor, index), end = Math.max(anchor, index);
            toggle(Array.from({ length: end - start + 1 }, (_, offset) => start + offset), true);
        } else {
            toggle([index]);
            setAnchor(index);
        }
        setFocus(index);
    };
    const selectedColumns = [...selected].sort((a, b) => a - b).map(index => comparison.columns[index]);
    const unavailable = selectedColumns.some(column =>
        (column.reference && !usableId(column.reference)) || (column.moving && !usableId(column.moving)));
    const residueIds = (side: 'reference' | 'moving') => [...new Set(selectedColumns.flatMap(column => {
        const id = usableId(column[side]);
        return id ? [id] : [];
    }))];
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
        {comparison.ambiguous && <p role="alert">Forward and reverse alignments disagree. The displayed pairings are uncertain.</p>}
        {weak && <p role="alert">The alignment has fewer than 10 matches, under 50% identity, or under 50% match coverage on a chain. Treat its pairings with caution.</p>}
        <p>Click a residue or gap to toggle its alignment column. Shift-click selects a range; arrow keys move between columns. Gaps are alignment gaps, not necessarily unobserved residues.</p>
        <div aria-label="Sequence selection controls">
            {(['match', 'substitution', 'gap', 'unknown'] as const).map(kind => {
                const indices = comparison.columns.flatMap((column, index) => column.kind === kind ? [index] : []);
                return <span key={kind}>
                    <button type="button" disabled={disabled || !indices.length} onClick={() => toggle(indices, true)}>Select {kind === 'match' ? 'matches' : `${kind}s`}</button>{' '}
                    <button type="button" disabled={disabled || !indices.some(index => selected.has(index))} onClick={() => toggle(indices, false)}>Deselect {kind === 'match' ? 'matches' : `${kind}s`}</button>{' '}
                </span>;
            })}
            <button type="button" disabled={disabled || !selected.size} onClick={() => toggle([...selected], false)}>Clear comparison selection</button>
        </div>
        <p role="status">Selected: {(['match', 'substitution', 'gap', 'unknown'] as const).map(kind => {
            const count = selectedColumns.filter(column => column.kind === kind).length;
            return `${count} ${count === 1 ? kind : kind === 'match' ? 'matches' : `${kind}s`}`;
        }).join(', ')}.</p>
        {unavailable && <p role="alert">Some selected residues have unavailable or ambiguous identifiers and cannot be highlighted or added to the movie.</p>}
        <div style={{ overflowX: 'auto' }} aria-label="Sequence alignment">
            {Array.from({ length: Math.ceil(comparison.columns.length / 50) }, (_, block) => {
                const columns = comparison.columns.slice(block * 50, block * 50 + 50);
                const row = (side: 'reference' | 'moving') => columns.map((column, offset) => {
                    const index = block * 50 + offset;
                    const description = `Column ${index + 1}: ${left} ${residueDetail(column, 'reference')} / ${right} ${residueDetail(column, 'moving')}: ${column.kind}`;
                    return <button key={index} type="button" disabled={disabled} aria-label={`${side === 'reference' ? 'AlignedTo' : 'Aligned'} ${description}`}
                        title={description} aria-pressed={selected.has(index)} tabIndex={side === 'reference' && focus === index ? 0 : -1}
                        ref={side === 'reference' ? element => { buttons.current[index] = element; } : undefined}
                        onFocus={() => setFocus(index)}
                        onClick={event => selectColumn(index, event.shiftKey)}
                        onKeyDown={event => {
                            const next = event.key === 'ArrowRight' ? Math.min(index + 1, comparison.columns.length - 1)
                                : event.key === 'ArrowLeft' ? Math.max(index - 1, 0)
                                    : event.key === 'Home' ? 0 : event.key === 'End' ? comparison.columns.length - 1 : undefined;
                            if (next === undefined) return;
                            event.preventDefault();
                            if (event.shiftKey) {
                                const start = anchor ?? index;
                                setAnchor(start);
                                toggle(Array.from({ length: Math.abs(next - start) + 1 }, (_, i) => Math.min(start, next) + i), true);
                            }
                            setFocus(next);
                            buttons.current[next]?.focus();
                        }}
                        style={{ padding: 0, border: 0, width: '1ch', font: 'inherit', cursor: 'pointer',
                            background: selected.has(index) ? '#1c5fa6' : 'transparent',
                            color: selected.has(index) ? '#fff' : column.kind === 'match' ? '#117333' : column.kind === 'substitution' ? '#9a3e00' : '#555' }}>
                        {column[side]?.proteinCode ?? '-'}
                    </button>;
                });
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
                            <li key={index}>{left} {residueDetail(column, 'reference')} / {right} {residueDetail(column, 'moving')}: {column.kind}</li>)}</ol>
                    </details>
                </div>;
            })}
        </div>
        <p>| match; . substitution; - gap; ? unknown residue.</p>
        <h4>Matching stretches</h4>
        <p>Select a stretch to toggle its columns. Selected residues are highlighted independently in each viewer using inspection colours.</p>
        <ol aria-label="Matching stretches">{stretches.map(stretch => {
            const first = comparison.columns[stretch.start], last = comparison.columns[stretch.end - 1];
            const indices = Array.from({ length: stretch.end - stretch.start }, (_, i) => stretch.start + i);
            return <li key={stretch.start}>
                <button type="button" disabled={disabled} aria-pressed={indices.every(index => selected.has(index))} onClick={() => toggle(indices)}>
                    {indices.length} residues: {left} {residueLabel(first, 'reference')}–{residueLabel(last, 'reference')} / {right} {residueLabel(first, 'moving')}–{residueLabel(last, 'moving')}
                </button>
            </li>;
        })}</ol>
        <button type="button" disabled={disabled || !selected.size || unavailable} onClick={() => {
            const message = onAddToMovie(slot, [residueIds('reference'), residueIds('moving')]);
            setMovieMessage(message || 'Added to movie inspection. The movie independently determines which residues are paired; substitutions may be visited separately.');
        }}>Add selected residues to movie inspection</button>
        <p>Movie inspection requires these residues to be selected in the stop’s Residue Controls. It independently determines pairings and requires Fly along axis.</p>
        {movieMessage && <p role="status">{movieMessage}</p>}
        {error && <p role="alert">{error}</p>}
    </>;
}
