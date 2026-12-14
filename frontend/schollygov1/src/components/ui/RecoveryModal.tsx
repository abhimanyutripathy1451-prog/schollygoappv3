import { onlineFetch } from '../../config/api';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from './Button';
import { Input } from './Input';
import { PinInput } from './PinInput';
import { RecoveryCodeDisplay } from './RecoveryCodeDisplay';
import { useAuthStore } from '../../stores/auth';
import { normalizeUsername } from '../../utils/authForms';
import { validatePin } from '../../utils/pin';

interface RecoveryModalProps {
    apiBase: string;
    initialUsername: string;
    onClose: () => void;
    onReturnToLogin: (username: string, confirmed?: boolean) => void;
}

export function RecoveryModal({ apiBase, initialUsername, onClose, onReturnToLogin }: RecoveryModalProps) {
    const { logout } = useAuthStore();
    const dialog = useRef<HTMLDialogElement>(null);
    const resultTitle = useRef<HTMLHeadingElement>(null);
    const [username, setUsername] = useState(initialUsername);
    const [code, setCode] = useState('');
    const [pin, setPin] = useState('');
    const [confirmation, setConfirmation] = useState('');
    const [busy, setBusy] = useState(false);
    const submitting = useRef(false);
    const [error, setError] = useState('');
    const [incomplete, setIncomplete] = useState(false);
    const [result, setResult] = useState<{ username: string; code: string } | null>(null);

    useEffect(() => {
        const node = dialog.current;
        node?.showModal();
        return () => node?.close();
    }, []);

    useEffect(() => {
        if (result) resultTitle.current?.focus();
    }, [result]);

    const resetPin = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (submitting.current || result || incomplete) return;
        const normalizedUsername = normalizeUsername(username);
        const recoveryCode = code;
        const pinError = validatePin(pin);
        if (!normalizedUsername) { setError('Enter your username.'); return; }
        if (!recoveryCode.trim()) { setError('Enter your recovery code.'); return; }
        if (pinError) { setError(pinError); return; }
        if (pin !== confirmation) { setError('Confirm your PIN by entering the same six digits.'); return; }

        submitting.current = true;
        setBusy(true);
        setError('');
        try {
            const response = await onlineFetch(`${apiBase}/auth/reset-pin`, {
                method: 'POST',
                cache: 'no-store',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    username: normalizedUsername,
                    recovery_code: recoveryCode,
                    new_pin: pin,
                    confirm_pin: confirmation
                })
            });
            if (!response.ok) {
                if (response.status === 429) {
                    setError('Too many reset attempts. Wait before trying again.');
                } else if (response.status >= 500) {
                    setError('PIN reset is temporarily unavailable. Please try again.');
                } else {
                    setError('Could not reset your PIN. Check your username, recovery code, and new PIN.');
                }
                return;
            }

            const data = await response.json().catch(() => null);
            logout();
            setCode('');
            setPin('');
            setConfirmation('');
            if (data?.login_required !== true || data.username !== normalizedUsername
                || typeof data.recovery_code !== 'string' || !data.recovery_code.trim()) {
                setIncomplete(true);
                return;
            }
            setResult({ username: data.username, code: data.recovery_code });
        } catch {
            setError('Connection interrupted. If your PIN changed, sign in using your new PIN. Check whether your new PIN works before trying another reset.');
        } finally {
            submitting.current = false;
            setBusy(false);
        }
    };

    const continueToLogin = () => {
        if (!result) return;
        setResult(null);
        onReturnToLogin(result.username);
    };

    const updatePin = (value: string, setValue: (value: string) => void) => {
        setValue(value);
        setError('');
    };

    return (
        <dialog ref={dialog} aria-labelledby="pinRecoveryTitle" onCancel={event => {
            event.preventDefault();
            if (!submitting.current && !result) onClose();
        }} className="m-auto max-h-[90dvh] w-11/12 max-w-lg overflow-y-auto rounded-2xl border border-border-subtle bg-bg-surface p-5 text-text-primary backdrop:bg-black/70 sm:p-7">
            {incomplete ? (
                <>
                    <h2 id="pinRecoveryTitle" className="mb-2 text-2xl font-black">Could not confirm PIN reset</h2>
                    <p role="alert" className="mb-5 text-sm text-text-secondary">The response did not include a usable replacement code. If your new PIN works, sign in and generate a recovery code from your profile.</p>
                    <Button type="button" onClick={() => onReturnToLogin(normalizeUsername(username), false)}>Go to Login</Button>
                </>
            ) : result ? (
                <>
                    <h2 id="pinRecoveryTitle" ref={resultTitle} tabIndex={-1} className="mb-2 text-2xl font-black">PIN reset</h2>
                    <p className="mb-5 text-sm text-text-secondary">Sign in with your new PIN.</p>
                    <RecoveryCodeDisplay username={result.username} recoveryCode={result.code} isReplacementCode
                        continueLabel="Continue to Login" onContinue={continueToLogin} />
                </>
            ) : (
                <>
                    <h2 id="pinRecoveryTitle" className="mb-5 text-2xl font-black">Reset your PIN</h2>
                    <form onSubmit={resetPin} className="space-y-4" noValidate>
                        <Input id="recoveryUsername" label="Username" value={username} autoComplete="username"
                            autoCapitalize="none" spellCheck={false} disabled={busy} required
                            onChange={event => { setUsername(event.target.value); setError(''); }} />
                        <Input id="recoveryCode" label="Recovery code" type="password" value={code}
                            autoComplete="off" autoCapitalize="none" spellCheck={false} disabled={busy} required
                            onChange={event => { setCode(event.target.value); setError(''); }}
                            onPaste={event => {
                                const pasted = event.clipboardData.getData('text');
                                const match = pasted.match(/^Recovery code:[ \t]*(.+)$/im);
                                if (match) {
                                    event.preventDefault();
                                    setCode(match[1]);
                                    setError('');
                                }
                            }} />
                        <PinInput id="recoveryPin" label="New six-digit PIN" value={pin} autoComplete="new-password"
                            disabled={busy} required onChange={value => updatePin(value, setPin)} />
                        <PinInput id="recoveryConfirmation" label="Confirm PIN" value={confirmation} autoComplete="new-password"
                            disabled={busy} required onChange={value => updatePin(value, setConfirmation)} />
                        {error && <p role="alert" className="text-sm text-semantic-error">{error}</p>}
                        <div className="flex flex-wrap gap-2">
                            <Button type="submit" isLoading={busy}>Reset PIN</Button>
                            <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>Cancel</Button>
                        </div>
                    </form>
                    <details className="mt-5 text-sm text-text-secondary">
                        <summary className="cursor-pointer font-semibold">Lost your recovery code?</summary>
                        <p className="mt-2">A forgotten PIN can only be reset with your current recovery code. Personal details, your mobile number, and email cannot be used to recover access.</p>
                    </details>
                </>
            )}
        </dialog>
    );
}
