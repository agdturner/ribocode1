/**
 * Test suite for NumberInput and PercentInput components.
 *
 * Copyright (c) 2024-now Ribocode contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @see https://github.com/ribocode-slola/ribocode1
 */
import { vi } from 'vitest';
import { render, fireEvent, screen } from '@testing-library/react';
import NumberInput from './NumberInput';
import PercentInput from './PercentInput';

/** Simulates typing, which produces input events with an inputType. */
const type = (input: HTMLElement, value: string) => fireEvent.input(input, { target: { value }, inputType: 'insertText' });
/** Simulates an arrow step, which produces input events without an inputType. */
const stepTo = (input: HTMLElement, value: string) => fireEvent.input(input, { target: { value } });

describe('NumberInput', () => {
    function setup(value = 0.8) {
        const onChange = vi.fn();
        const view = render(<NumberInput aria-label="Min Near" value={value} min={0.1} max={100} step={1} decimals={3} onChange={onChange} />);
        return { onChange, view, input: screen.getByLabelText('Min Near') as HTMLInputElement };
    }

    it('steps from multiples of the step so arrows give round values', () => {
        const { input } = setup();
        expect(input.type).toBe('number');
        expect(input.min).toBe('0');
        expect(input.max).toBe('100');
        expect(input.step).toBe('1');
        expect(input.value).toBe('0.8');
    });

    it('clamps arrow steps below the minimum at once', () => {
        const { input, onChange } = setup(1);
        stepTo(input, '0');
        expect(onChange).toHaveBeenLastCalledWith(0.1);
        stepTo(input, '2');
        expect(onChange).toHaveBeenLastCalledWith(2);
    });

    it('applies typed values once valid, waiting for Enter or blur to correct others', () => {
        const { input, onChange } = setup();
        type(input, '0');
        expect(onChange).not.toHaveBeenCalled();
        expect(input.value).toBe('0');
        type(input, '0.5');
        expect(onChange).toHaveBeenLastCalledWith(0.5);
        type(input, '150');
        expect(onChange).toHaveBeenCalledTimes(1);
        fireEvent.keyDown(input, { key: 'Enter' });
        expect(onChange).toHaveBeenLastCalledWith(100);
    });

    it('reverts an empty box on blur without applying it', () => {
        const { input, onChange } = setup();
        type(input, '');
        fireEvent.blur(input);
        expect(onChange).not.toHaveBeenCalled();
        expect(input.value).toBe('0.8');
    });

    it('rounds values and does not report unchanged ones', () => {
        const { input, onChange } = setup(0.30000000000000004);
        expect(input.value).toBe('0.3');
        type(input, '0.3');
        fireEvent.blur(input);
        expect(onChange).not.toHaveBeenCalled();
        type(input, '2.34567');
        expect(onChange).toHaveBeenLastCalledWith(2.346);
    });

    it('shows a value changed elsewhere instead of typed text', () => {
        const { input, onChange, view } = setup();
        type(input, '20');
        view.rerender(<NumberInput aria-label="Min Near" value={20} min={0.1} max={100} step={1} decimals={3} onChange={onChange} />);
        expect(input.value).toBe('20');
        view.rerender(<NumberInput aria-label="Min Near" value={7} min={0.1} max={100} step={1} decimals={3} onChange={onChange} />);
        expect(input.value).toBe('7');
    });
});

describe('PercentInput', () => {
    it('shows a fraction as a whole percentage with 5% arrow steps', () => {
        const onChange = vi.fn();
        render(<PercentInput aria-label="Opacity" value={0.454} min={10} onChange={onChange} />);
        const input = screen.getByLabelText('Opacity') as HTMLInputElement;
        expect(input.value).toBe('45');
        expect(input.step).toBe('5');
        expect(input.min).toBe('10');
        expect(screen.getByText('%')).toBeInTheDocument();
        stepTo(input, '50');
        expect(onChange).toHaveBeenLastCalledWith(0.5);
        type(input, '37.6');
        expect(onChange).toHaveBeenLastCalledWith(0.38);
        type(input, '5');
        fireEvent.blur(input);
        expect(onChange).toHaveBeenLastCalledWith(0.1);
    });
});
