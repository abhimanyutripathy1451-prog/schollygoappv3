import { onlineFetch } from '../../config/api';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import '../../views/auth/LoginCard.css';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { Card } from './Card';
import { Button } from './Button';
import { Input } from './Input';
import { PinInput } from './PinInput';
import { RecoveryCodeDisplay } from './RecoveryCodeDisplay';
import { useAuthStore } from '../../stores/auth';
import { isMobileNumber, normalizeUsername, validateUsername } from '../../utils/authForms';
import { validatePin } from '../../utils/pin';

interface RecoveryCardProps {
    apiBase: string;
    initialUsername: string;
    onClose: () => void;
    onReturnToLogin: (username: string, confirmed?: boolean) => void;
}

export function RecoveryCard({ apiBase, initialUsername, onClose, onReturnToLogin }: RecoveryCardProps) {
    const { logout } = useAuthStore();

    const resultTitle = useRef<HTMLHeadingElement>(null);
    const [username, setUsername] = useState(initialUsername);
    const [verifiedUser, setVerifiedUser] = useState('');
    const trimmed = username.trim();
    const digits = trimmed.replace(/^\+91/, '').replace(/ /g, '');
    const mobile = isMobileNumber(digits);
    const identifier = mobile ? digits : normalizeUsername(username);
    const identifierError = !trimmed ? 'Enter your username or mobile number.'
        : mobile ? undefined
        : /^\+/.test(trimmed) || trimmed.includes(' ')
            ? 'Enter a 10-digit Indian mobile number starting with 6, 7, 8 or 9.'
            : validateUsername(identifier);
    const [code, setCode] = useState('');
    const [pin, setPin] = useState('');
    const [confirmation, setConfirmation] = useState('');
    const [busy, setBusy] = useState(false);
    const submitting = useRef(false);
    const [error, setError] = useState('');
    const [incomplete, setIncomplete] = useState(false);
    const [result, setResult] = useState<{ username: string; code: string } | null>(null);

    useEffect(() => {
        resultTitle.current?.focus({ preventScroll: true });
        window.scrollTo(0, 0);
    }, [result, incomplete, verifiedUser]);

    useEffect(() => {
        const handleBack = () => {
            if (submitting.current || result) {
                // Keep the one-time replacement code visible until acknowledged.
                window.history.pushState({ pinRecovery: true }, '');
                return;
            }
            onClose();
        };
        const handleEscape = (event: KeyboardEvent) => {
            if (event.key === 'Escape' && !submitting.current && !result) onClose();
        };
        window.addEventListener('popstate', handleBack);
        window.addEventListener('keydown', handleEscape);
        return () => {
            window.removeEventListener('popstate', handleBack);
            window.removeEventListener('keydown', handleEscape);
        };
    }, [onClose, result]);

    const resetPin = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (submitting.current || result || incomplete) return;
        if (!verifiedUser) {
            if (identifierError) { setError(identifierError); return; }
            if (!code.trim()) { setError('Enter your recovery code.'); return; }
            submitting.current = true;
            setBusy(true);
            setError('');
            try {
                const response = await onlineFetch(apiBase + '/auth/verify-recovery', {
                    method: 'POST', cache: 'no-store',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ identifier, recovery_code: code })
                });
                if (!response.ok) {
                    setError(response.status === 429 ? 'Too many attempts. Wait before trying again.'
                        : response.status >= 500 ? 'Verification is temporarily unavailable. Please try again.'
                        : 'Check your username or mobile number and recovery code.');
                    return;
                }
                const data = await response.json();
                if (data?.verified !== true || typeof data.username !== 'string'
                    || validateUsername(data.username) || (!mobile && data.username !== identifier)) {
                    setError('Could not verify the recovery code. Please try again.');
                    return;
                }
                setVerifiedUser(data.username);
            } catch {
                setError('Could not verify the recovery code. Please try again.');
            } finally {
                submitting.current = false;
                setBusy(false);
            }
            return;
        }
        const pinError = validatePin(pin);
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
                    username: verifiedUser,
                    recovery_code: code,
                    new_pin: pin,
                    confirm_pin: confirmation
                })
            });
            if (!response.ok) {
                if (response.status === 429) {
                    setError('Too many attempts. Wait before trying again.');
                } else if (response.status >= 500) {
                    setError('PIN reset is temporarily unavailable. Please try again.');
                } else {
                    if (response.status === 401) {
                        setVerifiedUser('');
                        setCode('');
                        setPin('');
                        setConfirmation('');
                        setError('Your recovery code is no longer valid. Verify your current code again.');
                    } else {
                        setError('Could not reset your PIN. Check your new PIN and try again.');
                    }
                }
                return;
            }

            const data = await response.json().catch(() => null);
            logout();
            setCode('');
            setPin('');
            setConfirmation('');
            if (data?.login_required !== true || data.username !== verifiedUser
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
        <Card className="login-card recovery-card sign-in-panel w-full" aria-labelledby="pinRecoveryTitle">
            {incomplete ? (
                <>
                    <h2 id="pinRecoveryTitle" ref={resultTitle} tabIndex={-1} className="mb-2 text-2xl font-black">Could not confirm PIN reset</h2>
                    <p role="alert" className="mb-5 text-sm text-text-secondary">The response did not include a usable replacement code. If your new PIN works, sign in and generate a recovery code from your profile.</p>
                    <Button type="button" onClick={() => onReturnToLogin(verifiedUser, false)}>Go to Login</Button>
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
                    <button type="button" className="recovery-back" disabled={busy} onClick={onClose}>
                        <ArrowLeft size={16} aria-hidden="true" /> Back to Sign In
                    </button>
                    <h2 id="pinRecoveryTitle" ref={resultTitle} tabIndex={-1}>{verifiedUser ? 'Choose a new PIN' : 'Forgot PIN?'}</h2>
                    <p className="recovery-intro">{verifiedUser
                        ? 'Recovery code verified. Enter and confirm your new six-digit PIN.'
                        : 'Enter your username or Indian mobile number and your recovery code.'}</p>
                    <form onSubmit={resetPin} className="login-form" noValidate>
                        {!verifiedUser ? (
                            <>
                                <Input className="recovery-field" placeholder="Username or 10-digit mobile number" aria-describedby="identifierKind resetFeedback" id="recoveryUsername" maxLength={256} label="Username or mobile number" value={username} autoComplete="username"
                                    autoCapitalize="none" spellCheck={false} disabled={busy} required
                                    onChange={event => { setUsername(event.target.value); setError(''); }} />
                                <p id="identifierKind" role="status" className="mt-1 min-h-4 text-xs text-text-secondary">
                                    {trimmed && !identifierError && (mobile ? 'Detected Indian mobile number (+91)' : 'Detected username')}
                                </p>
                                <Input className="recovery-field" placeholder="Enter your recovery code" aria-describedby="resetFeedback" id="recoveryCode" label="Recovery code" type="password" value={code}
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
                            </>
                        ) : (
                            <>
                                <PinInput showToggleLabel describedBy="resetFeedback" id="recoveryPin" label="New six-digit PIN" value={pin} autoComplete="new-password"
                                    disabled={busy} required onChange={value => updatePin(value, setPin)} />
                                <PinInput showToggleLabel describedBy="resetFeedback" id="recoveryConfirmation" label="Confirm PIN" value={confirmation} autoComplete="new-password"
                                    disabled={busy} required onChange={value => updatePin(value, setConfirmation)} />
                            </>
                        )}
                        <div id="resetFeedback" className="min-h-10 pt-1 text-xs text-semantic-error" role="alert">
                            {error}
                        </div>
                        <Button type="submit" fullWidth isLoading={busy}>
                            {busy ? (verifiedUser ? 'Resetting PIN\u2026' : 'Verifying\u2026')
                                : <>{verifiedUser ? 'Reset PIN' : 'Verify Code'} <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" /></>}
                        </Button>
                    </form>
                    {!verifiedUser && <details className="mt-5 border-t border-border-subtle pt-2 text-sm text-text-secondary">
                        <summary className="cursor-pointer font-semibold leading-[44px]">Lost your recovery code?</summary>
                        <p className="mt-2">Your username or mobile number identifies your account. You still need the current recovery code to reset your PIN.</p>
                    </details>}
                </>
            )}
        </Card>
    );
}
