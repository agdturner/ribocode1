/**
 * Test suite for SubunitSelectButton component.
 * 
 * Copyright (c) 2024-now Ribocode contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @author Andy Turner
 * @version 1.0.0
 * @lastModified 2026-04-24
 * @see https://github.com/ribocode-slola/ribocode1
 */
import { vi } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import SubunitSelectButton from './Subunit';

describe('SubunitSelectButton', () => {
    it('renders None, All and selectable subunits', () => {
        const { getByLabelText, getByText } = render(
                <SubunitSelectButton
                    disabled={false}
                    selectedSubunit={undefined}
                    onSelect={() => {}}
                    id="test-subunit-select"
                />
        );
        expect(getByLabelText('Select')).toBeInTheDocument();
        ['All', 'Large', 'Small', 'Other'].forEach(opt => {
            expect(getByText(opt)).toBeInTheDocument();
        });
        expect(getByLabelText('Select')).toHaveValue('');
        expect(getByText('None')).toBeInTheDocument();
    });

    it('displays the explicit All value when selected', () => {
        const { getByLabelText } = render(
            <SubunitSelectButton disabled={false} selectedSubunit="All" onSelect={() => {}} id="legacy-select" />
        );
        expect(getByLabelText('Select')).toHaveValue('All');
    });

    it('renders with custom label', () => {
        const { getByLabelText } = render(
                <SubunitSelectButton
                    disabled={false}
                    selectedSubunit={undefined}
                    onSelect={() => {}}
                    label="Pick Subunit"
                    id="custom-subunit-select"
                />
        );
        expect(getByLabelText('Pick Subunit')).toBeInTheDocument();
    });

    it('shows selected subunit', () => {
        const { getByLabelText } = render(
            <SubunitSelectButton
                disabled={false}
                selectedSubunit={'Large'}
                onSelect={() => {}}
                id="select-subunit-test"
            />
        );
        expect((getByLabelText('Select') as HTMLSelectElement).value).toBe('Large');
    });

    it('calls onSelect with subunit when option is chosen', () => {
        const onSelect = vi.fn();
        const { getByLabelText } = render(
                <SubunitSelectButton
                    disabled={false}
                    selectedSubunit={undefined}
                    onSelect={onSelect}
                    id="test-subunit-select-onselect"
                />
        );
        fireEvent.change(getByLabelText('Select'), { target: { value: 'Small' } });
        expect(onSelect).toHaveBeenCalledWith('Small');
    });

    it('is disabled when disabled prop is true', () => {
        const { getByLabelText } = render(
            <SubunitSelectButton
                disabled={true}
                selectedSubunit={undefined}
                onSelect={() => {}}
                id="test-subunit-select-disabled"
            />
        );
        expect(getByLabelText('Select')).toBeDisabled();
    });
});
