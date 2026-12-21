import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { PluginUIContext } from 'molstar/lib/mol-plugin-ui/context';
import { vi } from 'vitest';
import SequenceComparison from './SequenceComparison';
import type { SequenceComparison as Comparison } from '../utils/sequenceComparison';

const mocks = vi.hoisted(() => ({ compare: vi.fn(), add: vi.fn(), dispose: vi.fn() }));
vi.mock('../utils/sequenceComparison', async importOriginal => ({
    ...await importOriginal<typeof import('../utils/sequenceComparison')>(),
    compareProteinSequences: mocks.compare,
}));
vi.mock('../utils/sequenceComparisonHighlight', () => ({
    SequenceComparisonHighlight: class {
        add = mocks.add;
        dispose = mocks.dispose;
    },
}));
const viewer = () => ({
    managers: { structure: { hierarchy: { current: { structures: ['left', 'right'].map(ref => ({
        cell: { transform: { ref }, obj: { data: {} } },
    })) } } } },
}) as unknown as PluginUIContext;
const props = {
    viewerA: viewer(), viewerB: viewer(), referenceRef: 'left', movingRef: 'right',
    reference: [{ chainId: 'CU', residueIds: [] }, { chainId: 'CP', residueIds: [] }],
    moving: [{ chainId: 'CU', residueIds: [] }, { chainId: 'CP', residueIds: [] }], disabled: false,
    onAddToMovie: vi.fn(() => ''),
    onHighlightTaskChange: vi.fn(),
};
const comparison = (): Comparison => ({
    columns: Array.from({ length: 10 }, (_, index) => {
        const anchor = { type: 'CA', key: String(index), x: 0, y: 0, z: 0,
            sequenceIndex: index + 1, residueId: String(index + 1), proteinCode: 'A' };
        return { reference: anchor, moving: anchor, kind: 'match' };
    }),
    matches: 10, aligned: 10, referenceCount: 10, movingCount: 10, ambiguous: false, missingPositions: [0, 0],
});

beforeEach(() => {
    mocks.compare.mockReset().mockReturnValue(comparison());
    mocks.add.mockReset().mockResolvedValue(undefined);
    mocks.dispose.mockReset().mockResolvedValue(undefined);
});

it('highlights a matching stretch in both viewers and clears it independently', async () => {
    render(<SequenceComparison {...props} />);
    expect(screen.getByText(/Identity: 10\/10/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /10 residues:/ }));
    await waitFor(() => expect(mocks.add).toHaveBeenCalledTimes(2));
    expect(mocks.add.mock.calls[0]).toEqual([props.viewerA, 'left', 'CU', expect.arrayContaining(['1', '10'])]);
    fireEvent.click(screen.getByRole('button', { name: 'Clear comparison selection' }));
    await waitFor(() => expect(mocks.dispose).toHaveBeenCalledTimes(1));
});

it('removes its own highlight when the chain pair changes', async () => {
    render(<SequenceComparison {...props} />);
    fireEvent.click(screen.getByRole('button', { name: /10 residues:/ }));
    await waitFor(() => expect(mocks.add).toHaveBeenCalledTimes(2));
    fireEvent.change(screen.getByLabelText('Chain selection slot'), { target: { value: '1' } });
    await waitFor(() => expect(mocks.dispose).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('button', { name: /^10 residues: CP A 1/ })).toBeInTheDocument();
});

it('selects columns, ranges and categories independently, including gaps and substitutions', async () => {
    const data = comparison();
    data.columns[1] = { ...data.columns[1], kind: 'substitution', moving: { ...data.columns[1].moving!, proteinCode: 'T' } };
    data.columns[2] = { ...data.columns[2], kind: 'gap', moving: undefined };
    mocks.compare.mockReturnValue(data);
    render(<SequenceComparison {...props} />);
    const reference = (number: number) => screen.getByRole('button', { name: new RegExp(`^AlignedTo Column ${number}:`) });
    const moving = (number: number) => screen.getByRole('button', { name: new RegExp(`^Aligned Column ${number}:`) });
    fireEvent.click(reference(1));
    fireEvent.click(moving(3), { shiftKey: true });
    expect(reference(1)).toHaveAttribute('aria-pressed', 'true');
    expect(moving(2)).toHaveAttribute('aria-pressed', 'true');
    expect(moving(3)).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Selected: 1 match, 1 substitution, 1 gap, 0 unknowns.')).toBeInTheDocument();
    await waitFor(() => expect(mocks.add).toHaveBeenLastCalledWith(props.viewerB, 'right', 'CU', ['1', '2']));
    fireEvent.click(screen.getByRole('button', { name: 'Deselect substitutions' }));
    expect(reference(2)).toHaveAttribute('aria-pressed', 'false');
    expect(reference(3)).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Select matches' }));
    expect(reference(10)).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Deselect matches' }));
    expect(reference(3)).toHaveAttribute('aria-pressed', 'true');
    expect(reference(10)).toHaveAttribute('aria-pressed', 'false');
    await waitFor(() => expect(mocks.add).toHaveBeenLastCalledWith(props.viewerA, 'left', 'CU', ['3']));
    fireEvent.click(screen.getByRole('button', { name: 'Add selected residues to movie inspection' }));
    expect(props.onAddToMovie).toHaveBeenLastCalledWith(0, [['3'], []]);
});

it('supports keyboard navigation and range selection', () => {
    render(<SequenceComparison {...props} />);
    const first = screen.getByRole('button', { name: /^AlignedTo Column 1:/ });
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowRight', shiftKey: true });
    expect(screen.getByRole('button', { name: /^AlignedTo Column 2:/ })).toHaveFocus();
    expect(first).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /^Aligned Column 2:/ })).toHaveAttribute('aria-pressed', 'true');
});

it('prevents movie transfer when selected residue identifiers are ambiguous', () => {
    const data = comparison();
    data.columns[0] = { ...data.columns[0], reference: { ...data.columns[0].reference!, ambiguousResidueId: true } };
    mocks.compare.mockReturnValue(data);
    render(<SequenceComparison {...props} />);
    fireEvent.click(screen.getByRole('button', { name: /^AlignedTo Column 1:/ }));
    expect(screen.getByRole('alert')).toHaveTextContent('unavailable or ambiguous identifiers');
    expect(screen.getByRole('button', { name: 'Add selected residues to movie inspection' })).toBeDisabled();
});

it('replaces an in-flight highlight with the latest selection', async () => {
    let finish!: () => void;
    const pending = new Promise<void>(resolve => { finish = resolve; });
    mocks.add.mockReturnValueOnce(pending);
    render(<SequenceComparison {...props} />);
    fireEvent.click(screen.getByRole('button', { name: /^AlignedTo Column 1:/ }));
    await waitFor(() => expect(mocks.add).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button', { name: /^AlignedTo Column 2:/ }));
    await act(async () => { finish(); await pending; });
    await waitFor(() => expect(mocks.add).toHaveBeenCalledTimes(3));
    expect(mocks.dispose).toHaveBeenCalledTimes(1);
    expect(mocks.add.mock.calls.slice(1)).toEqual([
        [props.viewerA, 'left', 'CU', ['1', '2']],
        [props.viewerB, 'right', 'CU', ['1', '2']],
    ]);
});

it('balances pending highlight tasks after a Strict Mode mount and unmount', async () => {
    props.onHighlightTaskChange.mockClear();
    const { unmount } = render(<React.StrictMode><SequenceComparison {...props} /></React.StrictMode>);
    fireEvent.click(screen.getByRole('button', { name: /^AlignedTo Column 1:/ }));
    await waitFor(() => expect(mocks.add).toHaveBeenCalledTimes(2));
    unmount();
    await waitFor(() => expect(props.onHighlightTaskChange.mock.calls.reduce((sum, [delta]) => sum + delta, 0)).toBe(0));
});

it('warns about uncertain alignments but allows selection', () => {
    mocks.compare.mockReturnValue({ ...comparison(), ambiguous: true });
    render(<SequenceComparison {...props} />);
    expect(screen.getByRole('alert')).toHaveTextContent('alignments disagree');
    expect(screen.getByRole('button', { name: /10 residues:/ })).toBeEnabled();
});

it('warns about weak alignments and reports zero aligned positions without NaN', () => {
    mocks.compare.mockReturnValue({ ...comparison(), matches: 0, aligned: 0 });
    render(<SequenceComparison {...props} />);
    expect(screen.getByText(/Identity: 0\/0 \(0.0%\)/)).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('fewer than 10 matches');
    expect(screen.getByRole('button', { name: /10 residues:/ })).toBeEnabled();
});

it('marks missing sequence positions and offers accessible column details', () => {
    const data = comparison();
    data.columns[3] = { ...data.columns[3], reference: { ...data.columns[3].reference!, sequenceIndex: 6 } };
    data.missingPositions = [2, 0];
    mocks.compare.mockReturnValue(data);
    render(<SequenceComparison {...props} />);
    expect(screen.getByText(/\^ marks a discontinuity/)).toBeInTheDocument();
    expect(screen.getByText('Residue correspondence for columns 1–10')).toBeInTheDocument();
    expect(screen.getByText('CU A 1 / CU A 1: match')).toBeInTheDocument();
});

it.each([1, 2])('cleans up when unmounted during viewer %i highlight creation', async pendingViewer => {
    let finish!: () => void;
    const pending = new Promise<void>(resolve => { finish = resolve; });
    if (pendingViewer === 1) mocks.add.mockReturnValueOnce(pending);
    else mocks.add.mockResolvedValueOnce(undefined).mockReturnValueOnce(pending);
    const { unmount } = render(<SequenceComparison {...props} />);
    fireEvent.click(screen.getByRole('button', { name: /10 residues:/ }));
    await waitFor(() => expect(mocks.add).toHaveBeenCalledTimes(pendingViewer));
    unmount();
    await act(async () => { finish(); await pending; });
    await waitFor(() => expect(mocks.dispose).toHaveBeenCalledTimes(1));
    expect(mocks.add).toHaveBeenCalledTimes(pendingViewer);
});

it('surfaces creation failures and cleans up partially created highlights', async () => {
    mocks.add.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('viewer failed'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<SequenceComparison {...props} />);
    fireEvent.click(screen.getByRole('button', { name: /10 residues:/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('viewer failed');
    expect(mocks.dispose).toHaveBeenCalled();
    log.mockRestore();
});
