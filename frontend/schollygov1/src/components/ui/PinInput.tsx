import { useId, useState, type ClipboardEvent } from 'react';
import { Input } from './Input';

interface PinInputProps {
    id?: string;
    name?: string;
    value: string;
    onChange: (value: string) => void;
    label?: string;
    placeholder?: string;
    error?: string;
    required?: boolean;
    disabled?: boolean;
    readOnly?: boolean;
    autoFocus?: boolean;
    autoComplete?: 'current-password' | 'new-password' | 'off';
}

const PIN_LENGTH = 6;
const asciiDigits = (value: string) => value.replace(/[^0-9]/g, '');

export function PinInput({
    value, onChange, id, label = 'PIN', error, autoComplete = 'current-password', ...inputProps
}: PinInputProps) {
    const generatedId = useId();
    const inputId = id ?? generatedId;
    const [visible, setVisible] = useState(false);
    const visibilityLabel = visible ? 'Hide PIN' : 'Show PIN';

    const updateValue = (next: string) => {
        if (next !== value) onChange(next);
    };

    const paste = (event: ClipboardEvent<HTMLInputElement>) => {
        if (inputProps.disabled || inputProps.readOnly) return;
        event.preventDefault();
        const input = event.currentTarget;
        const start = input.selectionStart ?? value.length;
        const end = input.selectionEnd ?? start;
        const available = PIN_LENGTH - (value.length - (end - start));
        const digits = asciiDigits(event.clipboardData.getData('text')).slice(0, Math.max(0, available));
        if (!digits) return;
        updateValue(value.slice(0, start) + digits + value.slice(end));
        requestAnimationFrame(() => {
            if (document.activeElement === input) input.setSelectionRange(start + digits.length, start + digits.length);
        });
    };

    return (
        <div className="min-w-0 space-y-2">
            <Input {...inputProps}
                id={inputId}
                label={label}
                value={value}
                type={visible ? 'text' : 'password'}
                inputMode="numeric"
                autoComplete={autoComplete}
                minLength={PIN_LENGTH}
                maxLength={PIN_LENGTH}
                pattern="[0-9]{6}"
                errorText={error}
                onChange={event => updateValue(asciiDigits(event.target.value).slice(0, PIN_LENGTH))}
                onPaste={paste}
            />
            <button type="button" aria-controls={inputId} disabled={inputProps.disabled}
                aria-label={label === 'PIN' ? visibilityLabel : `${visibilityLabel} (${label.replace('*', '').trim()})`}
                onClick={() => setVisible(shown => !shown)}
                className="rounded-md text-sm font-semibold text-brand-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2 focus-visible:ring-offset-bg-app disabled:cursor-not-allowed disabled:opacity-50">
                {visibilityLabel}
            </button>
        </div>
    );
}
