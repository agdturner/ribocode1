import React, { useState } from 'react';
import ResidueSelectButton from './buttons/select/Residue';
import { residueTypeBuckets, type ResidueLabelInfo } from '../utils/residue';

interface Props {
    label: string;
    id: string;
    labels: Map<string, ResidueLabelInfo>;
    selected: string[];
    onChange: (ids: string[]) => void;
}

export default function MovieResidueSelector({ label, id, labels, selected, onChange }: Props) {
    const [expanded, setExpanded] = useState<Record<string, boolean>>({});
    const ordered = [...labels.entries()].sort(([, a], [, b]) =>
        a.seqNumber - b.seqNumber || a.insCode.localeCompare(b.insCode)).map(([key]) => key);
    const selectedSet = new Set(selected);
    const change = (ids: string[], add: boolean) => {
        const next = new Set(selected);
        ids.forEach(residue => add ? next.add(residue) : next.delete(residue));
        onChange(ordered.filter(residue => next.has(residue)));
    };
    return <fieldset>
        <legend>{label}</legend>
        <ResidueSelectButton id={id} disabled={false} label="Select residues" residueLabels={labels}
            selectedResidueIds={selected} onSelect={onChange} />
        <button type="button" onClick={() => onChange(ordered)}>Select All</button>{' '}
        <button type="button" onClick={() => onChange([])}>Clear</button>{' '}
        <button type="button" onClick={() => onChange(ordered.filter(residue => !selectedSet.has(residue)))}>Invert</button>
        {residueTypeBuckets(ordered, labels).map(bucket => {
            const all = bucket.residueIds.every(residue => selectedSet.has(residue));
            return <div key={bucket.type}>
                <span>{bucket.type} ({bucket.count}) </span>
                <button type="button" aria-label={`${label}: ${all ? 'Clear' : 'Select'} ${bucket.type}`}
                    onClick={() => change(bucket.residueIds, !all)}>{all ? 'Clear' : 'Select'}</button>{' '}
                <button type="button" aria-label={`${label}: ${expanded[bucket.type] ? 'Hide' : 'Show'} ${bucket.type} list`}
                    aria-expanded={!!expanded[bucket.type]}
                    onClick={() => setExpanded(current => ({ ...current, [bucket.type]: !current[bucket.type] }))}>
                    {expanded[bucket.type] ? 'Hide list' : 'Show list'}
                </button>
                {expanded[bucket.type] && bucket.residueIds.map(residue => <label key={residue} style={{ display: 'block' }}>
                    <input type="checkbox" checked={selectedSet.has(residue)}
                        onChange={event => change([residue], event.target.checked)} /> {labels.get(residue)?.name ?? residue}
                </label>)}
            </div>;
        })}
    </fieldset>;
}
