import { API_BASE, onlineFetch } from '../../config/api';
import { useEffect, useRef, useState, type ReactNode, type FormEvent } from 'react';
import { ArrowRight, X } from 'lucide-react';
import { useAuthStore } from '../../stores/auth';
import { AuthLayout } from '../../components/layout/AuthLayout';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import './LoginCard.css';
import { PinInput } from '../../components/ui/PinInput';
import { useDeferUpdate } from '../../components/ui/PwaUpdates';

import { normalizeUsername, isMobileNumber, hasSessionGrant, validateUsername } from '../../utils/authForms';

const mobileHint = 'Enter 10 digits for an Indian mobile number starting with 6, 7, 8 or 9.';
const mobilePrefix = /^[6-9][0-9]{0,9}$/;

interface LoginViewProps {
    apiBase?: string;
    prefilledUsername?: string;
    notice?: string;
    recoveryCard?: ReactNode;
    onLoginSuccess: () => void;
    onNavigate: (route: string, username?: string) => void;
}

function retryDelay(response: Response): number {
    const header = response.headers.get('Retry-After')?.trim();
    if (!header) return 60_000;
    if (/^[0-9]+$/.test(header)) {
        const seconds = Number(header);
        return Number.isSafeInteger(seconds) ? seconds * 1000 : 60_000;
    }
    const date = Date.parse(header);
    return Number.isFinite(date) ? Math.max(0, date - Date.now()) : 60_000;
}

export default function LoginView({ apiBase = API_BASE, prefilledUsername = '', notice, recoveryCard, onLoginSuccess, onNavigate }: LoginViewProps) {
    const { startSession } = useAuthStore();
    const [username, setUsername] = useState(prefilledUsername);
    const [mobile, setMobile] = useState('');
    const [method, setMethod] = useState<'username' | 'mobile'>('username');
    const identifierInput = useRef<HTMLInputElement>(null);
    const [mobileError, setMobileError] = useState('');
    const byMobile = method === 'mobile';
    const identifier = byMobile ? mobile : normalizeUsername(username);
    const validation = byMobile
        ? (mobileError || (isMobileNumber(identifier) ? undefined : mobileHint))
        : !identifier ? 'Enter your username.'
        : isMobileNumber(identifier) ? 'Choose Mobile Number to use this number.' : validateUsername(identifier);
    const wasRecovering = useRef(false);
    useEffect(() => {
        if (wasRecovering.current && !recoveryCard) {
            if (notice) setMethod('username');
            window.scrollTo(0, 0);
            requestAnimationFrame(() => identifierInput.current?.focus({ preventScroll: true }));
        }
        wasRecovering.current = !!recoveryCard;
    }, [recoveryCard, notice]);
    const [pin, setPin] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const submitting = useRef(false);
    const [submitted, setSubmitted] = useState(false);
    const [error, setError] = useState('');
    const [retryAt, setRetryAt] = useState(0);
    const [remainingSeconds, setRemainingSeconds] = useState(0);
    const [limitedIdentifier, setLimitedIdentifier] = useState('');
    const waiting = remainingSeconds > 0 && limitedIdentifier === identifier;
    useDeferUpdate(isLoading || !!username || !!mobile || !!pin || waiting);

    useEffect(() => {
        setUsername(prefilledUsername);
    }, [prefilledUsername]);

    useEffect(() => {
        if (!retryAt) return;
        const updateCountdown = () => {
            const seconds = Math.max(0, Math.ceil((retryAt - Date.now()) / 1000));
            setRemainingSeconds(seconds);
            if (!seconds) setRetryAt(0);
        };
        updateCountdown();
        const timer = window.setInterval(updateCountdown, 1000);
        return () => window.clearInterval(timer);
    }, [retryAt]);

    const handleLogin = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (submitting.current || (limitedIdentifier === identifier && retryAt > Date.now())) return;
        setSubmitted(true);
        setError('');
        if (validation || !/^[0-9]{6}$/.test(pin)) return;

        submitting.current = true;
        setIsLoading(true);
        try {
            const response = await onlineFetch(`${apiBase}/auth/login`, {
                method: 'POST',
                cache: 'no-store',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username: identifier, login_method: method, pin })
            });
            if (response.status === 429) {
                const delay = retryDelay(response);
                setLimitedIdentifier(identifier);
                setRetryAt(Date.now() + delay);
                setRemainingSeconds(Math.ceil(delay / 1000));
                if (!delay) setError('Too many sign-in attempts. Please try again.');
                return;
            }
            if (!response.ok) {
                setError(response.status >= 400 && response.status < 500
                    ? (byMobile ? 'Incorrect mobile number or PIN.' : 'Incorrect username or PIN.')
                    : 'Sign-in is temporarily unavailable. Please try again.');
                return;
            }

            const data = await response.json().catch(() => null);
            const canonical = byMobile ? (data?.mobile_login === true ? data.username : null) : identifier;
            if (typeof canonical !== 'string' || validateUsername(canonical)
                || !hasSessionGrant(data, canonical) || !await startSession(canonical)) {
                setError('Could not start your session. Please try again.');
                return;
            }
            onLoginSuccess();
        } catch {
            setError('Could not connect to sign in. Please try again.');
        } finally {
            submitting.current = false;
            setIsLoading(false);
            setPin('');
            setSubmitted(false);
        }
    };

    const identifierError = submitted || (byMobile && mobileError) ? validation : undefined;
    const pinError = submitted && pin.length !== 6 ? 'Enter your six-digit PIN.' : undefined;
    const feedback = waiting ? 'Too many attempts. Try again in ' + remainingSeconds + 's.'
        : error || identifierError || pinError;

    return (
        <AuthLayout tagline="YOUR SYLLABUS. YOUR PRACTICE. YOUR PROGRESS.">
            {recoveryCard || <Card className="login-card sign-in-panel w-full">
                <h1>Welcome back</h1>
                <p className="intro">Sign in with your username or mobile number and 6-digit PIN.</p>
                {notice && <p role="status" className="mb-5 rounded-xl border border-border-subtle p-3 text-sm text-text-secondary">{notice}</p>}
                <form onSubmit={handleLogin} className="login-form" autoComplete="off" noValidate>
                    <div role="group" aria-label="Sign in with" className="login-method">
                        {(['username', 'mobile'] as const).map(option => (
                            <button key={option} type="button" aria-pressed={method === option}
                                disabled={isLoading} onClick={() => {
                                    if (method === option) return;
                                    setMethod(option);
                                    setMobileError('');
                                    setSubmitted(false);
                                    setError('');
                                    setPin('');
                                }}>
                                {option === 'username' ? 'Username' : 'Mobile Number'}
                            </button>
                        ))}
                    </div>
                    <label htmlFor={byMobile ? 'loginMobile' : 'loginUsername'}>
                        {byMobile ? 'Mobile number' : 'Username'}
                    </label>
                    <div className="identifier-row">
                        {byMobile && <span id="loginCountry" className="prefix">IN +91</span>}
                        <input ref={identifierInput} key={method} id={byMobile ? 'loginMobile' : 'loginUsername'}
                            type={byMobile ? 'tel' : 'text'} inputMode={byMobile ? 'numeric' : 'text'}
                            autoComplete="off"
                            readOnly
                            onFocus={(e) => e.currentTarget.removeAttribute('readonly')}
                            placeholder={byMobile ? 'e.g. 9876543210' : 'Enter your username'}
                            autoCapitalize="none" spellCheck={false}
                            value={byMobile ? mobile : username}
                            onChange={event => {
                                if (byMobile) {
                                    const next = event.target.value;
                                    setError('');
                                    if (next && !mobilePrefix.test(next)) {
                                        setMobileError(mobileHint);
                                        return;
                                    }
                                    setMobileError('');
                                    setMobile(next);
                                }
                                else setUsername(event.target.value);
                                setError('');
                            }}
                            onPaste={byMobile ? event => {
                                event.preventDefault();
                                const input = event.currentTarget;
                                const digits = event.clipboardData.getData('text').trim()
                                    .replace(/^\+91/, '').replace(/ /g, '');
                                const start = input.selectionStart ?? mobile.length;
                                const end = input.selectionEnd ?? start;
                                const next = mobile.slice(0, start) + digits + mobile.slice(end);
                                setError('');
                                if (!digits || !mobilePrefix.test(next)) {
                                    setMobileError(mobileHint);
                                    return;
                                }
                                setMobile(next);
                                setMobileError('');
                                requestAnimationFrame(() => input.setSelectionRange(start + digits.length, start + digits.length));
                            } : undefined}
                            onBlur={byMobile ? undefined : () => setUsername(normalizeUsername)}
                            pattern={byMobile ? '[6-9][0-9]{9}' : undefined}
                            maxLength={byMobile ? 10 : 256} required disabled={isLoading}
                            aria-invalid={!!identifierError}
                            aria-describedby={byMobile ? 'loginCountry loginFeedback' : 'loginFeedback'} />
                        {(byMobile ? mobile : username) && (
                            <button type="button" className="clear-identifier"
                                aria-label={byMobile ? 'Clear mobile number' : 'Clear username'}
                                disabled={isLoading}
                                onClick={() => {
                                    if (byMobile) setMobile('');
                                    else setUsername('');
                                    setSubmitted(false);
                                    setMobileError('');
                                    setError('');
                                    identifierInput.current?.focus();
                                }}>
                                <X size={17} aria-hidden="true" />
                            </button>
                        )}
                    </div>
                    <PinInput showToggleLabel id="loginPin" label="Six-digit PIN" required disabled={isLoading} autoComplete="off"
                        value={pin} onChange={value => { setPin(value); setError(''); }}
                        invalid={!!pinError} describedBy="loginFeedback" />
                    <div id="loginFeedback">
                        {feedback && <p role="alert" className="text-semantic-error">{feedback}</p>}
                    </div>
                    <Button type="submit" isLoading={isLoading} disabled={waiting} fullWidth>
                         {isLoading ? 'Signing in\u2026' : <>Sign In <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" /></>}
                    </Button>
                    <div className="login-links">
                        <button type="button" className="card-link" disabled={isLoading}
                            onClick={() => {
                                setPin('');
                                setSubmitted(false);
                                setError('');
                                onNavigate('recover-pin', byMobile ? mobile : username);
                            }}>
                            Forgot PIN?
                        </button>
                    </div>
                </form>
                <div className="login-footer">
                    Don&apos;t have an account?
                    <button type="button" disabled={isLoading} onClick={() => onNavigate('signup')} className="card-link">
                        Sign Up
                    </button>
                </div>
            </Card>}
        </AuthLayout>
    );
}
