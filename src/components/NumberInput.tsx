/**
 * Number box with arrow stepping, used for compact numeric settings.
 *
 * Copyright (c) 2024-now Ribocode contributors, licensed under MIT, See LICENSE file for more info.
 *
 * @see https://github.com/ribocode-slola/ribocode1
 */
import React, { useEffect, useState } from 'react';

export interface NumberInputProps {
    id?: string;
    value: number;
    min: number;
    max: number;
    /** Arrow step. Arrows move to multiples of the step, clamped to `min` and `max`. */
    step: number;
    /** Decimal places kept when applying and showing values. */
    decimals?: number;
    disabled?: boolean;
    title?: string;
    'aria-label'?: string;
    width?: number;
    /** Unit shown after the box, such as `%`. */
    suffix?: string;
    onChange: (value: number) => void;
}

/**
 * Arrow steps apply at once. Typed values apply as soon as they are valid and in range;
 * otherwise they are clamped, or reverted if empty, when the box loses focus or Enter is pressed.
 */
const NumberInput: React.FC<NumberInputProps> = ({
    id, value, min, max, step, decimals = 0, disabled, title, width = 64, suffix, onChange, 'aria-label': ariaLabel,
}) => {
    const [draft, setDraft] = useState<string | null>(null);
    const round = (n: number) => Number(n.toFixed(decimals));
    const shown = round(value);

    // Show values changed elsewhere, such as by loading a session, rather than stale typed text.
    useEffect(() => {
        setDraft(current => current !== null && round(Number(current)) !== shown ? null : current);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [shown]);

    const parse = (text: string) => {
        const parsed = Number(text);
        return text.trim() !== '' && Number.isFinite(parsed) ? parsed : undefined;
    };
    const apply = (next: number) => {
        const rounded = round(Math.max(min, Math.min(max, next)));
        if (rounded !== shown) onChange(rounded);
    };
    const commit = () => {
        if (draft === null) return;
        const parsed = parse(draft);
        if (parsed !== undefined) apply(parsed);
        setDraft(null);
    };

    return (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
            <input
                id={id}
                type="number"
                // Browsers step from `min`, so start from a multiple of the step to keep arrow values round.
                min={Math.floor(min / step) * step}
                max={max}
                step={step}
                value={draft ?? String(shown)}
                disabled={disabled}
                title={title}
                aria-label={ariaLabel}
                style={{ width }}
                onChange={e => {
                    const text = e.target.value;
                    const parsed = parse(text);
                    // Typing produces input events with an inputType; arrow steps do not.
                    const typed = Boolean((e.nativeEvent as InputEvent).inputType);
                    if (!typed) {
                        setDraft(null);
                        if (parsed !== undefined) apply(parsed);
                        return;
                    }
                    setDraft(text);
                    if (parsed !== undefined && parsed >= min && parsed <= max) apply(parsed);
                }}
                onBlur={commit}
                onKeyDown={e => {
                    if (e.key === 'Enter') commit();
                }}
            />
            {suffix && <span aria-hidden="true">{suffix}</span>}
        </span>
    );
};

export default NumberInput;
