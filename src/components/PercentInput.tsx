/**
 * Number box for a 0–1 fraction shown as a whole percentage.
 *
 * Copyright (c) 2024-now Ribocode contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @see https://github.com/ribocode-slola/ribocode1
 */
import React from 'react';
import NumberInput, { type NumberInputProps } from './NumberInput';

export interface PercentInputProps extends Omit<NumberInputProps, 'min' | 'max' | 'step' | 'decimals' | 'suffix'> {
    /** Range and arrow step in whole percent. */
    min?: number;
    max?: number;
    step?: number;
}

/** `value` and `onChange` use fractions from 0 to 1. */
const PercentInput: React.FC<PercentInputProps> = ({ value, onChange, min = 0, max = 100, step = 5, ...props }) => (
    <NumberInput {...props} value={value * 100} min={min} max={max} step={step} suffix="%"
        onChange={percent => onChange(percent / 100)} />
);

export default PercentInput;
