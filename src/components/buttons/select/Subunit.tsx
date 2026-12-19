/**
 * A subunit select button component for ribosome subunit selection (large/small).
 *
 * Copyright (c) 2024-now Ribocode contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Andy Turner
 * @version 1.0.0
 * @lastModified 2026-04-24
 * @see https://github.com/ribocode-slola/ribocode1
 */
import React from 'react';
import { idSuffix as selectIdSuffix } from './Select';
import { RibosomeSubunitSelection, RibosomeSubunitType, RibosomeSubunitTypes } from '../../../utils/subunit';

/**
 * Props for the SubunitSelectButton component.
 * @property disabled Whether the select button is disabled.
 * @property selectedSubunit The currently selected subunit.
 * @property onSelect Callback function when a subunit is selected.
 * @property label Optional label for the select button.
 * @property id A unique identifier for the select button.
 */
export interface SubunitSelectButtonProps {
    disabled: boolean;
    selectedSubunit?: RibosomeSubunitSelection;
    onSelect: (subunit: RibosomeSubunitSelection) => void;
    label?: string;
    id: string;
    title?: string;
}

/**
 * A select button for ribosome subunits (large/small).
 * @param disabled Whether the select button is disabled.
 * @param selectedSubunit The currently selected subunit.
 * @param onSelect Callback function when a subunit is selected.
 * @param label Optional label for the select button.
 * @param id A unique identifier for the select button.
 * @returns The SubunitSelectButton component.
 */
const SubunitSelectButton: React.FC<SubunitSelectButtonProps> = ({
    disabled,
    selectedSubunit,
    onSelect,
    label,
    id,
    title
}) => (
        <label title={title}>
            {label || 'Select'}
            <select
                className="msp-select msp-form-control"
                value={selectedSubunit ?? ''}
                onChange={e => onSelect(e.target.value as RibosomeSubunitSelection)}
                disabled={disabled}
                id={id ?? selectIdSuffix}
                title={title}
            >
                <option value="">None</option>
                {[...RibosomeSubunitTypes].map((opt: RibosomeSubunitType) => (
                    <option key={opt} value={opt}>{opt}</option>
                ))}
            </select>
        </label>
);

export default SubunitSelectButton;
