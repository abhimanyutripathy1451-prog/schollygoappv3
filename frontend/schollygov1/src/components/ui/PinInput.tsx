import { useEffect, useId, useState, type ClipboardEvent } from 'react';
import { Eye, EyeOff } from 'lucide-react';

interface PinInputProps {
    id?: string;
    name?: string;
    value: string;
    onChange: (value: string) => void;
    label?: string;
    placeholder?: string;
    error?: string;
    invalid?: boolean;
    describedBy?: string;
    showToggleLabel?: boolean;
    required?: boolean;
    disabled?: boolean;
    readOnly?: boolean;
    autoFocus?: boolean;
    autoComplete?: 'current-password' | 'new-password' | 'off';
}

const PIN_LENGTH = 6;
const asciiDigits = (value: string) => value.replace(/[^0-9]/g, '');

export function PinInput({
    value, onChange, id, label = 'PIN', error, invalid, describedBy, showToggleLabel = false, autoComplete = 'current-password', ...inputProps
}: PinInputProps) {
    const generatedId = useId();
    const inputId = id ?? generatedId;
    const [visible, setVisible] = useState(false);
    useEffect(() => {
        if (!value) setVisible(false);
    }, [value]);
    const visibilityLabel = visible ? 'Hide PIN' : 'Show PIN';

    const updateValue = (next: string) => {
        if (!inputProps.disabled && !inputProps.readOnly && next !== value) onChange(next);
    };

    const paste = (event: ClipboardEvent<HTMLInputElement>) => {
        if (inputProps.disabled || inputProps.readOnly) return;
        event.preventDefault();
        const input = event.currentTarget;
        const pasted = asciiDigits(event.clipboardData.getData('text'));
        if (pasted.length === PIN_LENGTH && input.selectionStart === input.selectionEnd) {
            updateValue(pasted);
            setPosition(PIN_LENGTH);
            input.setSelectionRange(PIN_LENGTH, PIN_LENGTH);
            return;
        }
        const start = input.selectionStart ?? value.length;
        const end = input.selectionEnd ?? start;
        const available = PIN_LENGTH - (value.length - (end - start));
        const digits = pasted.slice(0, Math.max(0, available));
        if (!digits) return;
        updateValue(value.slice(0, start) + digits + value.slice(end));
        requestAnimationFrame(() => {
            if (document.activeElement === input) input.setSelectionRange(start + digits.length, start + digits.length);
        });
    };

    const [position, setPosition] = useState(value.length);
    const Icon = visible ? EyeOff : Eye;
    const errorId = inputId + '-error';
    return (
        <div className="pin-field min-w-0">
            <label htmlFor={inputId} className="block mb-2 text-xs uppercase font-semibold tracking-wider text-text-secondary">{label}</label>
            <div className="pin-row" data-invalid={!!error || invalid}>
                <div className="relative min-w-0 flex-1">
                    <input {...inputProps} id={inputId} value={value} className="pin-native"
                        type={visible ? 'text' : 'password'} inputMode="numeric" autoComplete={autoComplete}
                        readOnly={inputProps.readOnly || autoComplete === 'off'}
                        onFocus={(e) => {
                            if (!inputProps.readOnly && autoComplete === 'off') e.currentTarget.removeAttribute('readonly');
                        }}
                        minLength={PIN_LENGTH} maxLength={PIN_LENGTH} pattern="[0-9]{6}"
                        aria-invalid={!!error || !!invalid} aria-describedby={error ? errorId : describedBy}
                        onChange={event => {
                            const next = asciiDigits(event.target.value).slice(0, PIN_LENGTH);
                            setPosition(event.target.selectionStart ?? next.length);
                            updateValue(next);
                        }}
                        onSelect={event => setPosition(event.currentTarget.selectionStart ?? value.length)}
                        onClick={event => {
                            const input = event.currentTarget;
                            const rect = input.getBoundingClientRect();
                            const i = Math.min(value.length, Math.max(0, Math.floor((event.clientX - rect.left) * 6 / rect.width)));
                            input.setSelectionRange(i, Math.min(i + 1, value.length));
                            setPosition(i);
                        }}
                        onPaste={paste} />
                    <div aria-hidden="true" className="pin-boxes">
                        {Array.from({ length: PIN_LENGTH }, (_, i) => (
                            <span key={i} data-current={i === Math.min(position, value.length, 5)}>
                                {value[i] && (visible ? value[i] : '\u2022')}
                            </span>
                        ))}
                    </div>
                </div>
                <button type="button" aria-controls={inputId} disabled={inputProps.disabled}
                    aria-label={visibilityLabel} aria-pressed={visible}
                    onClick={() => setVisible(shown => !shown)}
                    className="grid size-11 shrink-0 place-items-center rounded-lg text-text-secondary hover:text-text-primary focus-visible:ring-2 focus-visible:ring-brand-primary">
                    <Icon size={20} aria-hidden="true" /><span className={showToggleLabel ? undefined : 'sr-only'}>{visibilityLabel}</span>
                </button>
            </div>
            {!describedBy && <div className="min-h-5 pt-1 text-xs text-semantic-error">
                {error && <p id={errorId} role="alert">{error}</p>}
            </div>}
        </div>
    );
}
