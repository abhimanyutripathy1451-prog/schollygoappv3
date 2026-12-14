import { API_BASE, onlineFetch } from '../../config/api';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowRight } from 'lucide-react';
import { useAuthStore } from '../../stores/auth';
import { AuthLayout } from '../../components/layout/AuthLayout';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { PinInput } from '../../components/ui/PinInput';
import { useDeferUpdate } from '../../components/ui/PwaUpdates';

import { normalizeUsername, hasSessionGrant, validateUsername } from '../../utils/authForms';

interface LoginViewProps {
    apiBase?: string;
    prefilledUsername?: string;
    notice?: string;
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

export default function LoginView({ apiBase = API_BASE, prefilledUsername = '', notice, onLoginSuccess, onNavigate }: LoginViewProps) {
    const { startSession } = useAuthStore();
    const [username, setUsername] = useState(prefilledUsername);
    const [pin, setPin] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const submitting = useRef(false);
    const [submitted, setSubmitted] = useState(false);
    const [error, setError] = useState('');
    const [retryAt, setRetryAt] = useState(0);
    const [remainingSeconds, setRemainingSeconds] = useState(0);
    useDeferUpdate(isLoading || !!username || !!pin || remainingSeconds > 0);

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
        if (submitting.current || retryAt > Date.now()) return;
        setSubmitted(true);
        setError('');
        const normalizedUsername = normalizeUsername(username);
        if (validateUsername(normalizedUsername) || !/^[0-9]{6}$/.test(pin)) return;

        submitting.current = true;
        setIsLoading(true);
        try {
            const response = await onlineFetch(`${apiBase}/auth/login`, {
                method: 'POST',
                cache: 'no-store',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username: normalizedUsername, pin })
            });
            if (response.status === 429) {
                const delay = retryDelay(response);
                setRetryAt(Date.now() + delay);
                setRemainingSeconds(Math.ceil(delay / 1000));
                if (!delay) setError('Too many sign-in attempts. Please try again.');
                return;
            }
            if (!response.ok) {
                setError(response.status >= 400 && response.status < 500
                    ? 'Incorrect username or PIN. If you’ve tried several times, wait before trying again.'
                    : 'Sign-in is temporarily unavailable. Please try again.');
                return;
            }

            const grant = hasSessionGrant(await response.json().catch(() => null), normalizedUsername);
            if (!grant || !await startSession(normalizedUsername)) {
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

    return (
        <AuthLayout tagline="YOUR SYLLABUS. YOUR PRACTICE. YOUR PROGRESS.">
            <Card className="w-full shadow-2xl">
                <h1 className="mb-6 text-2xl font-black text-text-primary">Welcome Back</h1>
                {notice && <p role="status" className="mb-5 rounded-xl border border-border-subtle p-3 text-sm text-text-secondary">{notice}</p>}
                <form onSubmit={handleLogin} className="space-y-5" noValidate>
                    <Input id="loginUsername" label="Username" autoComplete="username" autoCapitalize="none" spellCheck={false}
                        value={username} onChange={event => { setUsername(event.target.value); setError(''); }}
                        onBlur={() => setUsername(normalizeUsername)}
                        maxLength={256} required disabled={isLoading}
                        errorText={submitted ? validateUsername(normalizeUsername(username)) : undefined} />
                    <PinInput id="loginPin" label="Six-digit PIN" required disabled={isLoading}
                        value={pin} onChange={value => { setPin(value); setError(''); }}
                        error={submitted && pin.length !== 6 ? 'Enter your six-digit PIN.' : undefined} />
                    {error && <p role="alert" className="text-sm text-semantic-error">{error}</p>}
                    {remainingSeconds > 0 && (
                        <div className="text-sm text-text-secondary">
                            <p role="alert">Too many sign-in attempts.</p>
                            <p>Try again in {remainingSeconds}s.</p>
                        </div>
                    )}
                    <Button type="submit" isLoading={isLoading} disabled={remainingSeconds > 0} fullWidth>
                        Sign In <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
                    </Button>
                    <button type="button" onClick={() => {
                        setPin('');
                        setSubmitted(false);
                        setError('');
                        onNavigate('recover-pin', username);
                    }}
                        aria-haspopup="dialog" disabled={isLoading}
                        className="mx-auto block text-sm font-bold text-brand-primary hover:text-brand-hover">
                        Forgot PIN?
                    </button>
                </form>
            </Card>
            <div className="relative z-10 mt-6 text-center">
                <button type="button" disabled={isLoading} onClick={() => onNavigate('signup')}
                    className="text-sm font-bold text-text-secondary hover:text-text-primary">
                    Don’t have an account? <span className="text-brand-primary">Sign Up</span>
                </button>
            </div>
        </AuthLayout>
    );
}
