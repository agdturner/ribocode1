import React, { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import MovieResidueSelector from './MovieResidueSelector';
import type { ResidueLabelInfo } from '../utils/residue';

const labels = new Map<string, ResidueLabelInfo>([
    ['1', { id: '1', name: 'ALA 1', compId: 'ALA', seqNumber: 1, insCode: '' }],
    ['2', { id: '2', name: 'GLY 2', compId: 'GLY', seqNumber: 2, insCode: '' }],
    ['3', { id: '3', name: 'ALA 3', compId: 'ALA', seqNumber: 3, insCode: '' }],
]);

function Selector({ label }: { label: string }) {
    const [selected, setSelected] = useState<string[]>([]);
    return <MovieResidueSelector label={label} id={label} labels={labels} selected={selected} onChange={setSelected} />;
}

it('selects and clears residue types without changing other selections or another dataset', () => {
    render(<><Selector label="Reference" /><Selector label="Moving" /></>);
    const reference = within(screen.getByRole('group', { name: 'Reference' }));
    const moving = within(screen.getByRole('group', { name: 'Moving' }));
    fireEvent.click(reference.getByRole('button', { name: 'Reference: Select GLY' }));
    fireEvent.click(reference.getByRole('button', { name: 'Reference: Select ALA' }));
    expect(reference.getByLabelText('Select residues')).toHaveValue(['1', '2', '3']);
    expect(moving.getByLabelText('Select residues')).toHaveValue([]);
    fireEvent.click(reference.getByRole('button', { name: 'Reference: Clear ALA' }));
    expect(reference.getByLabelText('Select residues')).toHaveValue(['2']);
    fireEvent.click(reference.getByRole('button', { name: 'Reference: Show ALA list' }));
    fireEvent.click(reference.getByRole('checkbox', { name: 'ALA 3' }));
    expect(reference.getByLabelText('Select residues')).toHaveValue(['2', '3']);
    fireEvent.click(reference.getByRole('button', { name: 'Invert' }));
    expect(reference.getByLabelText('Select residues')).toHaveValue(['1']);
    fireEvent.click(reference.getByRole('button', { name: 'Select All' }));
    expect(reference.getByLabelText('Select residues')).toHaveValue(['1', '2', '3']);
    fireEvent.click(reference.getByRole('button', { name: 'Clear' }));
    expect(reference.getByLabelText('Select residues')).toHaveValue([]);
});
