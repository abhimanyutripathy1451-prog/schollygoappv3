import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/Button';
import { PinInput } from '../../components/ui/PinInput';
import { RecoveryCodeDisplay } from '../../components/ui/RecoveryCodeDisplay';
import { useDeferUpdate } from '../../components/ui/PwaUpdates';
import { useAuthStore } from '../../stores/auth';
import { normalizeUsername } from '../../utils/authForms';
import { validatePin } from '../../utils/pin';

type Action = 'change-pin' | 'recovery-code';

interface AccountSecurityProps {
    apiBase: string;
    username: string;
    isSigningOut: boolean;
    onSignOut: () => void;
    onPinChanged: (username: string) => void;
}

export function AccountSecurity({ isSigningOut, onSignOut, ...options }: AccountSecurityProps) {
    const [action, setAction] = useState<Action | null>(null);
    return (
        <>
            <div className="flex flex-wrap gap-3">
                <Button type="button" variant="secondary" disabled={isSigningOut} onClick={() => setAction('change-pin')}>Change PIN</Button>
                <Button type="button" variant="secondary" disabled={isSigningOut} onClick={() => setAction('recovery-code')}>Generate New Recovery Code</Button>
                <Button type="button" variant="destructive" isLoading={isSigningOut} onClick={onSignOut}>Sign Out</Button>
            </div>
            <p className="mt-2 text-sm">On a shared device, sign out when you finish to protect your account.</p>
            {action && <SecurityDialog {...options} action={action} onClose={() => setAction(null)} />}
        </>
    );
}

export function SecurityDialog({ action, apiBase, username, onPinChanged, onClose, onRecoveryAcknowledged }: {
    action: Action;
    apiBase: string;
    username: string;
    onPinChanged?: (username: string) => void;
    onRecoveryAcknowledged?: () => void;
    onClose: () => void;
}) {
    const { authenticatedFetch } = useAuthStore();
    useDeferUpdate(true);
    const dialog = useRef<HTMLDialogElement>(null);
    const resultTitle = useRef<HTMLHeadingElement>(null);
    const [currentPin, setCurrentPin] = useState('');
    const [newPin, setNewPin] = useState('');
    const [confirmation, setConfirmation] = useState('');
    const [busy, setBusy] = useState(false);
    const submitting = useRef(false);
    const [error, setError] = useState('');
    const [replacement, setReplacement] = useState<string | null>(null);
    const changing = action === 'change-pin';
    const title = changing ? 'Change PIN' : 'Generate New Recovery Code';

    useEffect(() => {
        const node = dialog.current;
        node?.showModal();
        return () => node?.close();
    }, []);

    useEffect(() => {
        if (replacement !== null) resultTitle.current?.focus();
    }, [replacement]);

    const submit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (submitting.current || replacement !== null) return;
        if (!/^[0-9]{6}$/.test(currentPin)) { setError('Enter your current six-digit PIN.'); return; }
        if (changing) {
            const pinError = validatePin(newPin);
            if (pinError) { setError(pinError); return; }
            if (newPin === currentPin) { setError('Choose a different PIN.'); return; }
            if (newPin !== confirmation) { setError('Enter the same six digits to confirm your new PIN.'); return; }
        }

        const path = changing ? 'change-pin' : 'recovery-code/regenerate';
        const payload = changing
            ? { current_pin: currentPin, new_pin: newPin, confirm_pin: confirmation }
            : { current_pin: currentPin };
        submitting.current = true;
        setBusy(true);
        setError('');
        try {
            const response = await authenticatedFetch(`${apiBase}/auth/${path}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            }, true);
            if (!response.ok) {
                setError(response.status === 401 ? 'Check your current PIN and try again.'
                    : response.status === 403 ? 'You do not have permission to complete this action.'
                    : response.status === 422 ? 'Check the PIN fields and try again.'
                    : response.status === 429 ? 'Too many attempts. Wait before trying again.'
                    : changing ? 'Could not confirm the PIN change. Check which PIN works before trying again.'
                    : 'Could not confirm whether the recovery code changed. Generate another code if you need a confirmed replacement.');
                return;
            }
            const data = await response.json().catch(() => null);
            if (changing) {
                if (data?.login_required !== true) {
                    setError('Could not confirm the PIN change. Sign out and check which PIN works before trying again.');
                    return;
                }
                setCurrentPin('');
                setNewPin('');
                setConfirmation('');
                onPinChanged?.(normalizeUsername(username));
                return;
            }
            if (typeof data?.recovery_code !== 'string' || !data.recovery_code.trim()) {
                setError('No replacement code was returned. Generate another code if you need a confirmed replacement.');
                return;
            }
            setReplacement(data.recovery_code);
        } catch {
            setError(changing
                ? 'Could not confirm the PIN change. Check your connection and which PIN works before retrying.'
                : 'Could not confirm whether the recovery code changed. Check your connection before retrying.');
        } finally {
            submitting.current = false;
            setCurrentPin('');
            setBusy(false);
        }
    };

    const editPin = (setValue: (value: string) => void) => (value: string) => {
        setValue(value);
        setError('');
    };

    return (
        <dialog ref={dialog} aria-labelledby="accountSecurityTitle" onCancel={event => {
            event.preventDefault();
            if (!submitting.current && replacement === null) onClose();
        }} className="m-auto max-h-[90dvh] w-11/12 max-w-lg overflow-y-auto rounded-2xl border border-border-subtle bg-bg-surface p-5 text-text-primary backdrop:bg-black/70 sm:p-7">
            {replacement !== null ? (
                <>
                    <h3 ref={resultTitle} tabIndex={-1} id="accountSecurityTitle" className="mb-4 text-xl font-black">Recovery code replaced</h3>
                    <RecoveryCodeDisplay username={username} recoveryCode={replacement} isReplacementCode
                        continueLabel={onRecoveryAcknowledged ? 'Continue to Dashboard' : 'Back to Profile'}
                        onContinue={() => { setReplacement(null); (onRecoveryAcknowledged ?? onClose)(); }} />
                </>
            ) : (
                <>
                    <h3 id="accountSecurityTitle" className="mb-2 text-xl font-black">{title}</h3>
                    <p className="mb-4 text-sm text-text-secondary">{changing
                        ? 'Changing your PIN signs you out on all devices. Sign in again with your new PIN.'
                        : 'Generating a new code immediately invalidates your current recovery code.'}</p>
                    <form onSubmit={submit} className="space-y-4" noValidate>
                        <PinInput id="securityCurrentPin" label="Current PIN" required disabled={busy}
                            value={currentPin} onChange={editPin(setCurrentPin)} />
                        {changing && (
                            <>
                                <PinInput id="securityNewPin" label="New six-digit PIN" autoComplete="new-password"
                                    required disabled={busy} value={newPin} onChange={editPin(setNewPin)} />
                                <PinInput id="securityConfirmPin" label="Confirm New PIN" autoComplete="new-password"
                                    required disabled={busy} value={confirmation} onChange={editPin(setConfirmation)} />
                            </>
                        )}
                        {error && <p role="alert" className="text-sm text-semantic-error">{error}</p>}
                        <div className="flex flex-wrap gap-2">
                            <Button type="submit" isLoading={busy}>{title}</Button>
                            <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>Cancel</Button>
                        </div>
                    </form>
                </>
            )}
        </dialog>
    );
}
