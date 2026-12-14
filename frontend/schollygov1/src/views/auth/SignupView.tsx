import { API_BASE, onlineFetch } from '../../config/api';
import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { AuthLayout } from '../../components/layout/AuthLayout';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { PinInput } from '../../components/ui/PinInput';
import { AvatarContainer } from '../../components/ui/AvatarContainer';
import { RecoveryCodeDisplay } from '../../components/ui/RecoveryCodeDisplay';
import { useAuthStore } from '../../stores/auth';
import { isMobileNumber, normalizeUsername, hasSessionGrant, validateUsername } from '../../utils/authForms';
import { signupRecoveryKey, hasPendingSignupRecovery, setPendingSignupRecovery } from '../../utils/signupRecovery';
import { validatePin } from '../../utils/pin';
import { 
    User as UserIcon, AlertCircle, ArrowRight, ArrowLeft, Loader2,
    BookOpen, Users, Shield, Check, RefreshCw
} from 'lucide-react';

interface SignupViewProps {
    apiBase?: string;
    onToggleLogin: (username?: string) => void;
    onContinueToDashboard: () => void;
}

export default function SignupView({ apiBase = API_BASE, onToggleLogin, onContinueToDashboard }: SignupViewProps) {
    const shouldReduceMotion = useReducedMotion();
    const { user, startSession, fetchUser } = useAuthStore();

    // ── Reduced-motion-aware animation presets ─────────────────────────────
    // Spread {...stepMotion} on every step motion.div. When the user has
    // enabled "Reduce Motion" in their OS settings, all horizontal slides
    // are replaced with simple opacity crossfades (WCAG 2.3.3 / APCA).
    const stepMotion = shouldReduceMotion
        ? { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { duration: 0.15 } }
        : { initial: { opacity: 0, x: 30 }, animate: { opacity: 1, x: 0 }, exit: { opacity: 0, x: -30 }, transition: { type: 'spring' as const, stiffness: 300, damping: 25 } };

    const successMotion = shouldReduceMotion
        ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.15 } }
        : { initial: { opacity: 0, scale: 0.95 }, animate: { opacity: 1, scale: 1 }, exit: { opacity: 0, scale: 1.05 }, transition: { type: 'spring' as const, stiffness: 300, damping: 25 } };
    
    const [step, setStep] = useState(1);
    
    // --- Step 1: The Persona ---
    const [avatar, setAvatar] = useState('Felix');
    const [userId, setUserId] = useState('');
    const [userIdStatus, setUserIdStatus] = useState<'idle' | 'checking' | 'available' | 'taken' | 'error'>('idle');
    const [userIdSuggestions, setUserIdSuggestions] = useState<string[]>([]);
    const checkUserIdTimeout = useRef<NodeJS.Timeout | null>(null);
    const usernameRequest = useRef<AbortController | null>(null);

    useEffect(() => () => {
        if (checkUserIdTimeout.current) clearTimeout(checkUserIdTimeout.current);
        usernameRequest.current?.abort();
    }, []);

    // --- Step 2: The Curriculum ---
    const [goalType, setGoalType] = useState<'school_board' | 'competitive_exam' | ''>('');
    const [selectedCurriculumCode, setSelectedCurriculumCode] = useState('');
    const [schoolName, setSchoolName] = useState('');
    
    const [availableCurriculums, setAvailableCurriculums] = useState<{code: string, name: string, board: string, grade: string, type?: string}[]>([]);
    const [curriculumsLoading, setCurriculumsLoading] = useState(true);
    const [curriculumsError, setCurriculumsError] = useState(false);

    useEffect(() => {
        const controller = new AbortController();
        setCurriculumsLoading(true);
        onlineFetch(`${apiBase}/curriculums`, { signal: controller.signal, cache: 'no-store' })
            .then(res => {
                if (!res.ok) throw new Error('Failed to load curriculums');
                return res.json();
            })
            .then(data => {
                if (!Array.isArray(data)) throw new Error('Unexpected curriculums response');
                setAvailableCurriculums(data);
                setCurriculumsError(false);
            })
            .catch(err => { if (err.name !== 'AbortError') setCurriculumsError(true); })
            .finally(() => { if (!controller.signal.aborted) setCurriculumsLoading(false); });
        return () => controller.abort();
    }, [apiBase]);

    const filteredCurriculums = availableCurriculums.filter(c => !goalType || (c.type ?? 'school_board') === goalType);

    // --- Step 3: The Vault ---
    const [fullName, setFullName] = useState('');
    const [mobile, setMobile] = useState('');
    const [mobileStatus, setMobileStatus] = useState<'idle' | 'checking' | 'available' | 'taken' | 'error'>('idle');
    const checkMobileTimeout = useRef<NodeJS.Timeout | null>(null);
    const mobileRequest = useRef<AbortController | null>(null);
    
    const [pin, setPin] = useState('');
    const [pinConfirmation, setPinConfirmation] = useState('');
    const [inviteCode, setInviteCode] = useState('');
    const [showInviteCode, setShowInviteCode] = useState(false);
    const [inviteCodeStatus, setInviteCodeStatus] = useState<'idle' | 'checking' | 'valid' | 'invalid' | 'error'>('idle');
    const checkInviteCodeTimeout = useRef<NodeJS.Timeout | null>(null);
    const inviteRequest = useRef<AbortController | null>(null);

    useEffect(() => () => {
        if (checkMobileTimeout.current) clearTimeout(checkMobileTimeout.current);
        if (checkInviteCodeTimeout.current) clearTimeout(checkInviteCodeTimeout.current);
        mobileRequest.current?.abort();
        inviteRequest.current?.abort();
    }, []);

    // ── Step 3 refs for auto-focus on validation error (Phase 4) ──────────
    const fullNameRef    = useRef<HTMLInputElement>(null);
    const mobileFieldRef = useRef<HTMLInputElement>(null);

    // ── Step 3 onBlur touched state (inline validation, not mid-keystroke) ─
    const [fullNameTouched,      setFullNameTouched]      = useState(false);
    const [detailsSubmitted, setDetailsSubmitted] = useState(false);
    const [step3MobileTouched,   setStep3MobileTouched]   = useState(false);

    // --- Misc States ---
    const [errorMsg, setErrorMsg] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const signupPending = useRef(false);
    const recoveryMarker = useRef('');
    const [registrationUncertain, setRegistrationUncertain] = useState(false);
    const [generatedRollNumber, setGeneratedRollNumber] = useState('');
    const [recoveryCode, setRecoveryCode] = useState('');
    const [recoveryCodeSaved, setRecoveryCodeSaved] = useState(false);
    const [sessionError, setSessionError] = useState('');
    const [canRetrySession, setCanRetrySession] = useState(false);

    // --- Input Handlers ---
    const checkUserId = (input: string) => {
        const val = normalizeUsername(input);
        setUserId(val);
        setUserIdStatus('idle');
        setErrorMsg('');
        
        if (checkUserIdTimeout.current) clearTimeout(checkUserIdTimeout.current);
        usernameRequest.current?.abort();
        setUserIdSuggestions([]);
        
        if (!validateUsername(val)) {
            setUserIdStatus('checking');
            checkUserIdTimeout.current = setTimeout(() => {
                const controller = new AbortController();
                usernameRequest.current = controller;
                onlineFetch(`${apiBase}/auth/check-username?username=${encodeURIComponent(val)}`, { signal: controller.signal, cache: 'no-store' })
                    .then(res => {
                        if (!res.ok) throw new Error("API responded with an error");
                        return res.json();
                    })
                    .then(data => {
                        if (controller.signal.aborted) return;
                        if (data.available === true) {
                            setUserIdStatus('available');
                        } else if (data.available === false) {
                            setUserIdStatus('taken');
                            const suggestions = Array.isArray(data.suggestions)
                                ? data.suggestions
                                    .filter((item: unknown): item is string => typeof item === 'string')
                                    .map(normalizeUsername)
                                    .filter((item: string) => item !== val && !validateUsername(item))
                                : [];
                            setUserIdSuggestions([...new Set<string>(suggestions)].slice(0, 3));
                        } else {
                            throw new Error('Unexpected username availability response');
                        }
                    })
                    .catch(() => {
                        if (controller.signal.aborted) return;
                        setUserIdStatus('error');
                    });
            }, 500);
        }
    };

    const usernameError = (userId && validateUsername(userId))
        || (userIdStatus === 'taken' ? 'That username is taken. Please choose another.' : undefined)
        || (userIdStatus === 'error' ? 'Could not check username availability. Please try again.' : undefined);

    const handleUserIdInput = (e: React.ChangeEvent<HTMLInputElement>) => checkUserId(e.target.value);

    const checkMobile = (input: string) => {
        const val = input.replace(/[^0-9]/g, '').slice(0, 10);
        setMobile(val);
        setMobileStatus('idle');
        setErrorMsg('');

        if (checkMobileTimeout.current) clearTimeout(checkMobileTimeout.current);
        mobileRequest.current?.abort();

        if (isMobileNumber(val)) {
            setMobileStatus('checking');
            checkMobileTimeout.current = setTimeout(() => {
                const controller = new AbortController();
                mobileRequest.current = controller;
                onlineFetch(`${apiBase}/auth/check-mobile?mobile=${encodeURIComponent(val)}`, { signal: controller.signal, cache: 'no-store' })
                    .then(res => { if (!res.ok) throw new Error('Mobile check failed'); return res.json(); })
                    .then(data => {
                        if (controller.signal.aborted) return;
                        if (data.available === true) {
                            setMobileStatus('available');
                        } else if (data.available === false) {
                            setMobileStatus('taken');
                        } else {
                            throw new Error('Unexpected mobile availability response');
                        }
                    })
                    .catch(() => { if (!controller.signal.aborted) setMobileStatus('error'); });
            }, 500);
        }
    };

    const handleInviteCodeInput = (e: React.ChangeEvent<HTMLInputElement>) => {
        const val = e.target.value.trim().toUpperCase();
        setInviteCode(val);
        setInviteCodeStatus('idle');
        
        if (checkInviteCodeTimeout.current) clearTimeout(checkInviteCodeTimeout.current);
        inviteRequest.current?.abort();
        
        if (val.length >= 3) {
            setInviteCodeStatus('checking');
            checkInviteCodeTimeout.current = setTimeout(() => {
                const controller = new AbortController();
                inviteRequest.current = controller;
                onlineFetch(`${apiBase}/auth/check-invite-code?code=${encodeURIComponent(val)}`, { signal: controller.signal, cache: 'no-store' })
                    .then(res => { if (!res.ok) throw new Error('Invite code check failed'); return res.json(); })
                    .then(data => {
                        if (controller.signal.aborted) return;
                        if (data.valid === true && data.type === 'student') {
                            setInviteCodeStatus('valid');
                        } else if (data.valid === false || data.valid === true) {
                            setInviteCodeStatus('invalid');
                        } else {
                            throw new Error('Unexpected invite code response');
                        }
                    })
                    .catch(() => { if (!controller.signal.aborted) setInviteCodeStatus('error'); });
            }, 500);
        } else if (val.length === 0) {
             setInviteCodeStatus('idle');
        }
    };

    const validateStep = (currentStep: number) => {
        if (currentStep === 1) {
            const validationError = validateUsername(userId);
            if (validationError) return validationError;
            if (userIdStatus === 'checking') return "Still checking username availability... please wait.";
            if (userIdStatus === 'taken') return "That username is taken. Please choose another.";
        }
        if (currentStep === 2) {
            if (!goalType) return "Please tell us what you are preparing for.";
            if (curriculumsLoading) return "Curriculums are still loading. Please wait.";
            if (curriculumsError) return "Could not load curriculums. Please try again later.";
            if (!availableCurriculums.some(c => c.code === selectedCurriculumCode && (c.type ?? 'school_board') === goalType)) return "Please select a curriculum.";
        }
        if (currentStep === 3) {
            if (!fullName.trim() || fullName.trim().length < 3 || fullName.trim().length > 100) return "Please enter your full name (3–100 characters).";
            if (!isMobileNumber(mobile)) return "Enter 10 digits starting with 6, 7, 8, or 9.";
            if (mobileStatus === 'checking') return "Still checking the mobile number. Please wait.";
            if (mobileStatus === 'taken') return "This mobile number is already registered.";
            const pinError = validatePin(pin);
            if (pinError) return pinError;
            if (pinConfirmation.length !== 6) return 'Enter all six digits to confirm your PIN.';
            if (pinConfirmation !== pin) return 'PINs do not match.';
            if (inviteCode && (inviteCode.length < 3 || inviteCodeStatus === 'invalid' || inviteCodeStatus === 'checking')) return "Please enter a valid student invite code or leave it blank.";
        }
        return null;
    };

    const handleNext = () => {
        const err = validateStep(step);
        if (err) {
            setErrorMsg(err);
            return;
        }
        setErrorMsg('');
        setStep(step + 1);
    };

    const loadSignupSession = async (load: () => Promise<boolean>) => {
        setSessionError('');
        try {
            if (await load()) return;
        } catch {
            // Registration succeeded, so retry session validation without resubmitting signup.
        }
        setSessionError('Your account was created, but we could not load your session.');
    };

    const retrySession = async () => {
        setIsLoading(true);
        await loadSignupSession(fetchUser);
        setIsLoading(false);
    };

    const completeSignup = async (e: React.FormEvent) => {
        e.preventDefault();
        if (signupPending.current || step !== 3) return;
        setDetailsSubmitted(true);
        const err = validateStep(1) || validateStep(2) || validateStep(3);
        if (err) {
            setErrorMsg(err);
            // Phase 4: shift keyboard focus to the first offending Step-3 field
            // so the user never has to scroll to discover the error.
            if (step === 3) {
                if (!fullName || fullName.length < 3)        fullNameRef.current?.focus();
                else if (!isMobileNumber(mobile))    mobileFieldRef.current?.focus();
            }
            return;
        }
        
        const match = availableCurriculums.find(c => c.code === selectedCurriculumCode);
        if (!match) return;
        signupPending.current = true;
        setRegistrationUncertain(false);
        setIsLoading(true);
        setErrorMsg('');
        let requestSent = false;
        try {
            recoveryMarker.current = await signupRecoveryKey(userId);
            const alreadyPending = hasPendingSignupRecovery(recoveryMarker.current);
            setPendingSignupRecovery(recoveryMarker.current, true);
            requestSent = true;
            const res = await onlineFetch(`${apiBase}/auth/signup`, {
                method: 'POST',
                cache: 'no-store',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    username: userId,
                    avatar_seed: avatar,
                    board: match.board,
                    grade: match.grade,
                    curriculum_code: match.code,
                    school: schoolName.trim() || null,
                    full_name: fullName.trim(),
                    mobile,
                    pin,
                    pin_confirmation: pinConfirmation,
                    invite_code: inviteCode || null
                })
            });

            const data = await res.json().catch(() => null);
            
            if (res.ok) {
                const grant = hasSessionGrant(data, userId);
                const code = data?.username === userId && typeof data.recovery_code === 'string' && data.recovery_code.trim()
                    ? data.recovery_code : '';
                setGeneratedRollNumber(grant && code && typeof data.roll_number === 'string' ? data.roll_number : '');
                setRecoveryCode(code);
                setPin('');
                setPinConfirmation('');
                setInviteCode('');
                setFullName('');
                setMobile('');
                setSchoolName('');
                setStep(4);
                if (grant && code) {
                    setCanRetrySession(true);
                    await loadSignupSession(() => startSession(userId, 'signup'));
                } else {
                    setSessionError('Registration returned incomplete details. Try signing in to finish setting up your recovery code.');
                }
                return;
            }
            if (res.status >= 400 && res.status < 500 && !alreadyPending) setPendingSignupRecovery(recoveryMarker.current, false);
            if (res.status >= 500) setRegistrationUncertain(true);
            const detail = data?.detail;
            if (res.status === 409 && detail === 'Username is already registered.') {
                setUserIdStatus('taken');
                setStep(1);
            } else if (res.status === 409 && detail === 'Mobile number is already registered.') {
                setMobileStatus('taken');
            } else if (res.status === 429) {
                setErrorMsg('Too many registration attempts. Wait before trying again.');
            } else if (res.status === 400 && detail === 'Invalid invite code.') {
                setInviteCodeStatus('invalid');
            } else if (res.status === 400 && (detail === 'Select an active board and grade.' || detail === 'Choose a grade from 5 to 12.')) {
                setStep(2);
                setErrorMsg('Select an active board and grade.');
            } else if (res.status === 422 && detail === 'This username is reserved.') {
                setStep(1);
                setErrorMsg('This username is reserved.');
            } else if (res.status === 422 && detail === 'Enter a full name of at least three characters.') {
                setFullNameTouched(true);
                fullNameRef.current?.focus();
                setErrorMsg('Enter a full name of at least three characters.');
            } else if (res.status === 422 && detail === 'PIN confirmation does not match.') {
                setErrorMsg('PINs do not match.');
            } else if (res.status === 422 && detail === 'Choose a less predictable PIN.') {
                setErrorMsg('Choose a less predictable PIN.');
            } else {
                setErrorMsg(res.status === 422 ? 'Check the registration fields and try again.'
                    : 'Could not confirm registration. If the account was created, sign in before trying again.');
            }
        } catch {
            setRegistrationUncertain(requestSent);
            setErrorMsg(requestSent ? 'Connection interrupted. Registration may have completed. Try signing in before submitting again.'
                : 'Registration needs browser storage to keep your recovery setup pending. Enable browser storage and try again.');
        } finally {
            setPin('');
            setPinConfirmation('');
            signupPending.current = false;
            setIsLoading(false);
        }
    };

    return (
        <AuthLayout tagline="LEARN. PRACTICE. LEVEL UP.">
            <motion.div
                initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 20 }}
                animate={shouldReduceMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
                exit={shouldReduceMotion    ? { opacity: 0 } : { opacity: 0, y: -20 }}
                transition={shouldReduceMotion ? { duration: 0.15 } : { type: 'spring', stiffness: 300, damping: 25 }}
                className="w-full flex flex-col h-full relative"
            >
                <Card className="flex-1 shadow-2xl group border-[rgba(255,255,255,0.08)] p-6 md:px-8 md:py-6 overflow-hidden">
                <div className="absolute -right-20 -top-20 w-64 h-64 bg-brand-primary/5 rounded-full blur-3xl pointer-events-none group-hover:bg-brand-primary/10 transition-colors duration-500"></div>
                {/* Steps Header */}
                <div className="flex items-center justify-between mb-8 relative z-10">
                    <div className="flex items-center gap-3">
                        <div className="w-12 h-12 bg-bg-surface-elevated border border-border-subtle rounded-2xl flex items-center justify-center shadow-inner">
                            {step === 1 && <UserIcon className="w-6 h-6 text-brand-primary" />}
                            {step === 2 && <BookOpen className="w-6 h-6 text-brand-primary" />}
                            {step === 3 && <Shield className="w-6 h-6 text-brand-primary" />}
                            {step >= 4 && <Check className="w-6 h-6 text-semantic-success" />}
                        </div>
                        <div>
                            <h2 className="text-xl font-black text-text-primary tracking-wide">
                                {step === 1 && "The Persona"}
                                {step === 2 && "The Curriculum"}
                                {step === 3 && "Account Details"}
                                {step === 4 && (canRetrySession ? "Account created" : "Finish registration")}
                            </h2>
                            <p className="text-sm font-semibold text-text-secondary">
                                {step < 4 ? `Step ${step} of 3` : "Recovery setup"}
                            </p>
                        </div>
                    </div>
                    {step < 4 && (
                        <div className="flex gap-1.5">
                            {[1, 2, 3].map(i => (
                                <div key={i} className={`h-2.5 rounded-full transition-all duration-300 ${i === step ? 'w-8 bg-brand-primary shadow-[0_0_10px_rgba(250,204,21,0.5)]' : i < step ? 'w-2.5 bg-brand-primary/50' : 'w-2.5 bg-border-subtle'}`} />
                            ))}
                        </div>
                    )}
                </div>

                {/* Phase 1 fix: removed `step > 1` gate so Step-1 errors are visible */}
                {errorMsg && step < 4 && (
                    <motion.div
                        role="alert"
                        aria-live="assertive"
                        aria-atomic="true"
                        initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -10 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="mb-6 bg-semantic-error/5 border-l-4 border-semantic-error/50 p-4 rounded-r-xl flex items-center gap-3"
                    >
                        <AlertCircle className="w-5 h-5 text-semantic-error flex-shrink-0" />
                        <p className="text-sm font-medium text-semantic-error">{errorMsg}</p>
                    </motion.div>
                )}

                <div className="flex-1 relative z-10 overflow-y-auto no-scrollbar pb-6">
                    <AnimatePresence mode="wait">
                        {step === 1 && (
                            <motion.div key="step1" {...stepMotion} className="space-y-4">
                                <div className="flex flex-col items-center justify-center pt-2">
                                    <div className="relative group">
                                        {/* Phase 2: meaningful alt text for screen readers */}
                                        <AvatarContainer
                                            src={`https://api.dicebear.com/9.x/personas/svg?seed=${avatar}&backgroundColor=transparent`}
                                            alt={`Avatar persona: ${avatar}`}
                                            size="xl"
                                            className="group-hover:border-brand-primary/50 group-hover:shadow-lg group-hover:scale-105 bg-[#1F2937]"
                                        />
                                        {/* Phase 2: focus-visible ring + descriptive aria-label on shuffle button */}
                                        <button
                                            type="button"
                                            aria-label={`Shuffle avatar — currently showing ${avatar}`}
                                            onClick={() => {
                                                const avatars = ['Felix', 'Aneka', 'Jocelyn', 'Mimi', 'Jasper', 'Sawyer', 'Bandit', 'Ginger'];
                                                const next = (avatars.indexOf(avatar) + 1) % avatars.length;
                                                setAvatar(avatars[next]);
                                            }}
                                            className="absolute -bottom-4 -right-4 bg-bg-surface border-2 border-border-subtle rounded-full p-3 text-brand-primary hover:bg-brand-primary hover:text-black transition-all shadow-xl hover:scale-110 active:scale-95 cursor-pointer z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2 focus-visible:ring-offset-bg-app"
                                            title="Shuffle Avatar"
                                        >
                                            <RefreshCw className="w-5 h-5" />
                                        </button>
                                    </div>
                                    <p className="text-xs font-bold text-text-secondary uppercase tracking-widest mt-6">Your Player Avatar</p>
                                </div>

                                <div aria-live="polite">
                                    <Input
                                        id="userId"
                                        label="GAMERTAG *"
                                        helperText="Your public username for the learning arena."
                                        value={userId}
                                        onChange={handleUserIdInput}
                                        placeholder="Choose a cool gamertag"
                                        autoComplete="username"
                                        autoCapitalize="none"
                                        spellCheck={false}
                                        success={userIdStatus === 'available'}
                                        errorText={usernameError || errorMsg || undefined}
                                        icon={
                                            userIdStatus === 'checking'  ? <Loader2 className="w-5 h-5 animate-spin text-brand-primary" /> :
                                            userIdStatus === 'available' ? <Check   className="w-5 h-5 text-semantic-success" /> : null
                                        }
                                        iconPosition="right"
                                    />
                                    {userIdStatus === 'available' && (
                                        <p className="text-xs text-semantic-success mt-2 font-medium">Gamertag is available!</p>
                                    )}
                                    {userIdStatus === 'error' && (
                                        <button type="button" onClick={() => checkUserId(userId)} className="mt-2 text-sm font-semibold text-brand-primary">
                                            Retry username check
                                        </button>
                                    )}
                                    {userIdStatus === 'taken' && userIdSuggestions.length > 0 && (
                                        <div className="mt-2">
                                            <p className="text-xs text-text-secondary font-medium mb-1">Try one of these</p>
                                            <div className="flex flex-wrap gap-2">
                                                {userIdSuggestions.map(s => (
                                                    // Phase 2: aria-label + 44px-minimum touch target (py-2 px-3) + focus ring
                                                    <button
                                                        key={s}
                                                        type="button"
                                                        aria-label={`Use suggested gamertag: ${s}`}
                                                        onClick={() => checkUserId(s)}
                                                        className="text-xs bg-bg-surface-elevated border border-border-subtle px-3 py-2 rounded-md text-text-secondary hover:text-text-primary transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-1 focus-visible:ring-offset-bg-app"
                                                    >
                                                        {s}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </motion.div>
                        )}

                        {step === 2 && (
                            <motion.div key="step2" {...stepMotion} className="space-y-4">
                                <div>
                                    <label id="goalTypeLabel" className="text-xs font-semibold text-text-secondary uppercase tracking-wider mb-2 block flex items-center">
                                        Choose Your Arena <span className="text-semantic-error ml-1 font-bold text-sm leading-none">*</span>
                                    </label>
                                    <div className="flex gap-3" role="radiogroup" aria-labelledby="goalTypeLabel">
                                        {/* Phase 1 fix: added `relative` so the abs-positioned checkmark badge stays inside this card */}
                                        {/* Phase 2: added focus-visible ring to both arena cards */}
                                        <button
                                            type="button"
                                            role="radio"
                                            aria-checked={goalType === 'school_board'}
                                            onClick={() => { setGoalType('school_board'); setSelectedCurriculumCode(''); }}
                                            className={`flex-1 py-4 px-4 rounded-xl text-sm font-bold border-2 transition-all flex flex-col items-center gap-2 relative cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2 focus-visible:ring-offset-bg-app ${
                                                goalType === 'school_board'
                                                    ? 'bg-brand-primary/10 border-brand-primary text-brand-primary shadow-[0_0_15px_rgba(250,204,21,0.2)]'
                                                    : 'bg-bg-surface border-border-subtle text-text-secondary hover:border-border-subtle/80 hover:text-text-primary'
                                            }`}
                                        >
                                            <BookOpen className="w-6 h-6" />
                                            School Boards
                                            {goalType === 'school_board' && (
                                                <div className="absolute top-2 right-2 bg-brand-primary rounded-full p-0.5">
                                                    <Check className="w-3 h-3 text-black" />
                                                </div>
                                            )}
                                        </button>
                                        <button
                                            type="button"
                                            role="radio"
                                            aria-checked={false}
                                            disabled
                                            className={`flex-1 py-4 px-4 rounded-xl text-sm font-bold border-2 transition-all flex flex-col items-center gap-2 relative cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2 focus-visible:ring-offset-bg-app ${
                                                goalType === 'competitive_exam'
                                                    ? 'bg-brand-primary/10 border-brand-primary text-brand-primary shadow-[0_0_15px_rgba(250,204,21,0.2)]'
                                                    : 'bg-bg-surface border-border-subtle text-text-secondary hover:border-border-subtle/80 hover:text-text-primary'
                                            }`}
                                        >
                                            <Users className="w-6 h-6" />
                                            Competitive Exams (Unavailable)
                                            {goalType === 'competitive_exam' && (
                                                <div className="absolute top-2 right-2 bg-brand-primary rounded-full p-0.5">
                                                    <Check className="w-3 h-3 text-black" />
                                                </div>
                                            )}
                                        </button>
                                    </div>
                                </div>

                                {/* Phase 3: inner reveal animation also respects reduced motion */}
                                {goalType && (
                                    <motion.div
                                        initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
                                        animate={shouldReduceMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
                                        className="space-y-5"
                                    >
                                        <div>
                                            <label htmlFor="curriculumSelect" className="text-xs font-semibold text-text-secondary uppercase tracking-wider mb-2 block flex items-center">
                                                {goalType === 'school_board' ? 'Select Curriculum' : 'Select Exam'}
                                                <span className="text-semantic-error ml-1 font-bold text-sm leading-none">*</span>
                                            </label>
                                            {filteredCurriculums.length === 0 ? (
                                                <div className="bg-bg-surface-elevated border border-border-subtle rounded-xl p-4 text-center">
                                                    <p className="text-sm font-bold text-brand-primary">{curriculumsLoading ? 'Loading curriculums...' : curriculumsError ? 'Could not load curriculums' : 'No curriculums available'}</p>
                                                    <p className="text-xs text-text-secondary mt-1">{curriculumsError ? 'Please try again later.' : !curriculumsLoading ? 'Select another arena or check back later.' : ''}</p>
                                                </div>
                                            ) : (
                                                <div className="relative">
                                                    <select
                                                        id="curriculumSelect"
                                                        value={selectedCurriculumCode}
                                                        onChange={(e) => setSelectedCurriculumCode(e.target.value)}
                                                        className="w-full bg-bg-surface border-2 border-border-subtle rounded-xl px-4 py-3 pr-10 text-text-primary text-sm font-bold focus:border-brand-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2 focus-visible:ring-offset-bg-app transition-colors shadow-inner appearance-none cursor-pointer"
                                                    >
                                                        <option value="" disabled>Choose an option...</option>
                                                        {filteredCurriculums.map(c => (
                                                            <option key={c.code} value={c.code}>{c.name}</option>
                                                        ))}
                                                    </select>
                                                    <div className="pointer-events-none absolute inset-y-0 right-3 flex items-center" aria-hidden="true">
                                                        <svg className="w-4 h-4 text-text-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                                            <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                                                        </svg>
                                                    </div>
                                                </div>
                                            )}
                                        </div>

                                        <div>
                                            <Input
                                                id="schoolName"
                                                label="School Name (Optional)"
                                                value={schoolName}
                                                onChange={e => setSchoolName(e.target.value)}
                                                placeholder="Enter school name"
                                            />
                                        </div>
                                    </motion.div>
                                )}
                            </motion.div>
                        )}

                        {step === 3 && (
                            <motion.div key="step3" {...stepMotion} className="space-y-4">
                                {/* Phase 4: ref for auto-focus on error + onBlur inline validation */}
                                <div>
                                    <Input
                                        id="fullName"
                                        ref={fullNameRef}
                                        label="Full Name *"
                                        value={fullName}
                                        onChange={e => setFullName(e.target.value)}
                                        onBlur={() => setFullNameTouched(true)}
                                        placeholder="e.g., John Doe"
                                        errorText={
                                            (detailsSubmitted || fullNameTouched) && (fullName.trim().length < 3 || fullName.trim().length > 100)
                                                ? 'Please enter your full name (3–100 characters).'
                                                : undefined
                                        }
                                    />
                                </div>

                                <div>
                                    <Input
                                        id="mobile"
                                        ref={mobileFieldRef}
                                        label="Mobile Number *"
                                        type="tel"
                                        inputMode="numeric"
                                        autoComplete="tel-national"
                                        value={mobile}
                                        onChange={event => checkMobile(event.target.value)}
                                        onBlur={() => setStep3MobileTouched(true)}
                                        maxLength={10}
                                        placeholder="10-digit number"
                                        helperText="Enter your Indian mobile number without +91."
                                        success={mobileStatus === 'available'}
                                        errorText={
                                            (detailsSubmitted || (step3MobileTouched && mobile.length > 0)) && !isMobileNumber(mobile)
                                                ? 'Enter 10 digits starting with 6, 7, 8, or 9.'
                                                : mobileStatus === 'taken'
                                                    ? 'This mobile number is already registered.'
                                                    : mobileStatus === 'error' ? 'Could not check this mobile number.'
                                                    : undefined
                                        }
                                        icon={mobileStatus === 'checking' ? <Loader2 className="w-5 h-5 animate-spin text-brand-primary" />
                                            : mobileStatus === 'available' ? <Check className="w-5 h-5 text-semantic-success" aria-hidden="true" /> : undefined}
                                        iconPosition="right"
                                    />
                                    <div aria-live="polite">
                                        {mobileStatus === 'available' && <p className="mt-2 text-xs font-medium text-semantic-success">Mobile number is available.</p>}
                                        {mobileStatus === 'error' && (
                                            <button type="button" onClick={() => checkMobile(mobile)} className="mt-2 text-sm font-semibold text-brand-primary">
                                                Retry mobile check
                                            </button>
                                        )}
                                    </div>
                                </div>

                                <div className="space-y-3">
                                    <PinInput id="signupPin" label="Create a six-digit PIN *" required
                                        autoComplete="new-password" disabled={isLoading} value={pin}
                                        onChange={value => { setPin(value); setErrorMsg(''); }}
                                        error={detailsSubmitted || pin.length === 6 ? validatePin(pin) : undefined} />
                                    <PinInput id="signupPinConfirmation" label="Confirm PIN *" required
                                        autoComplete="new-password" disabled={isLoading} value={pinConfirmation}
                                        onChange={value => { setPinConfirmation(value); setErrorMsg(''); }}
                                        error={detailsSubmitted && pinConfirmation.length !== 6 ? 'Enter all six digits to confirm your PIN.'
                                            : pinConfirmation.length === 6 && pinConfirmation !== pin ? 'PINs do not match.' : undefined} />
                                </div>

                                <div aria-live="polite">
                                    {!showInviteCode && !inviteCode ? (
                                        <button 
                                            type="button" 
                                            onClick={() => setShowInviteCode(true)}
                                            className="text-xs font-bold text-brand-primary hover:text-[#FDE047] transition-colors flex items-center gap-1 cursor-pointer mt-2"
                                        >
                                            Have an invite code?
                                        </button>
                                    ) : (
                                        <div>
                                            <Input
                                                id="inviteCode"
                                                label="Invite Code (Optional)"
                                                value={inviteCode}
                                                onChange={handleInviteCodeInput}
                                                maxLength={20}
                                                placeholder="Enter invite code"
                                                helperText="Add a referral code if another student invited you."
                                                className="uppercase font-mono tracking-widest"
                                                autoComplete="off"
                                                success={inviteCodeStatus === 'valid'}
                                                errorText={inviteCodeStatus === 'invalid' ? "Invalid student code. Leave blank if you don't have one." : inviteCodeStatus === 'error' ? 'Could not check this code.' : undefined}
                                                icon={inviteCodeStatus === 'checking' ? <Loader2 className="w-5 h-5 animate-spin text-brand-primary" /> : undefined}
                                                iconPosition="right"
                                            />
                                            {inviteCodeStatus === 'valid' && (
                                                <motion.div
                                                    initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -5 }}
                                                    animate={{ opacity: 1, y: 0 }}
                                                    className="mt-2 bg-semantic-success/10 border border-semantic-success/20 px-3 py-2 rounded-lg inline-block"
                                                >
                                                    <p className="text-xs text-semantic-success font-bold">Valid student invite code.</p>
                                                </motion.div>
                                            )}
                                        </div>
                                    )}
                                </div>
                            </motion.div>
                        )}
                        
                        {step === 4 && (
                            // Phase 3: successMotion respects prefers-reduced-motion (scale → fade)
                            <motion.div key="success" {...successMotion} className="text-center py-6">
                                {recoveryCode && !sessionError && (
                                    <>
                                        <div className="w-20 h-20 bg-semantic-success/10 border border-semantic-success/30 rounded-full flex items-center justify-center mx-auto mb-6 shadow-[0_0_30px_rgba(0,255,163,0.2)]">
                                            <Check className="w-10 h-10 text-semantic-success" />
                                        </div>
                                        <p className="text-text-secondary text-sm mb-4">Save your recovery code to finish setting up your account.</p>
                                    </>
                                )}

                                {generatedRollNumber && <div className="bg-bg-surface-elevated border border-border-subtle rounded-card p-4 mb-8">
                                    <p className="text-xs font-semibold text-text-muted uppercase tracking-widest mb-1">Your Roll Number</p>
                                    <p className="text-2xl font-black text-brand-primary tracking-wider font-mono">{generatedRollNumber}</p>
                                </div>}

                                {recoveryCode ? (
                                    <RecoveryCodeDisplay username={userId} code={recoveryCode} onAcknowledge={setRecoveryCodeSaved} />
                                ) : <p role="alert" className="mb-4 text-sm text-text-secondary">Signup did not return a recovery code.</p>}
                                {sessionError && (
                                    <div className="mb-4 space-y-2">
                                        <p role="alert" className="text-sm text-semantic-error">{sessionError}</p>
                                        {canRetrySession && (
                                            <Button type="button" size="sm" variant="secondary" onClick={retrySession}>Retry loading session</Button>
                                        )}
                                        <Button type="button" size="sm" variant="ghost"
                                            disabled={isLoading || Boolean(recoveryCode && !recoveryCodeSaved)}
                                            onClick={() => {
                                                if (recoveryCode && recoveryCodeSaved) setPendingSignupRecovery(recoveryMarker.current, false);
                                                setRecoveryCode('');
                                                setRecoveryCodeSaved(false);
                                                onToggleLogin(userId);
                                            }}>
                                            Go to Login
                                        </Button>
                                    </div>
                                )}
                                <Button type="button" onClick={() => {
                                    if (user?.username !== userId || !recoveryCode || !recoveryCodeSaved) return;
                                    setPendingSignupRecovery(recoveryMarker.current, false);
                                    setRecoveryCode('');
                                    setRecoveryCodeSaved(false);
                                    onContinueToDashboard();
                                }} isLoading={isLoading} disabled={user?.username !== userId || !recoveryCode || !recoveryCodeSaved} fullWidth>
                                    Continue to Dashboard
                                    <ArrowRight className="w-5 h-5 ml-2" />
                                </Button>
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>

                {step === 3 && registrationUncertain && (
                    <Button type="button" variant="ghost" onClick={() => onToggleLogin(userId)}>Go to Login</Button>
                )}

                {/* Footer Navigation */}
                {step < 4 && (
                    <div className="pt-4 mt-auto border-t border-border-subtle/30 flex items-center justify-between relative z-10">
                        {step > 1 && (
                            // Phase 2: focus ring + adequate padding on Back nav button
                            <button
                                type="button"
                                disabled={isLoading}
                                onClick={() => { setStep(step - 1); setErrorMsg(''); }}
                                className="flex items-center gap-2 text-text-secondary hover:text-text-primary transition-colors cursor-pointer font-bold text-sm rounded-md px-1 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/60 focus-visible:ring-offset-1 focus-visible:ring-offset-bg-app"
                            >
                                <ArrowLeft className="w-4 h-4" />
                                Back
                            </button>
                        )}
                        
                        {step === 3 ? (
                            <Button
                                onClick={completeSignup}
                                isLoading={isLoading}
                                className="ml-auto"
                            >
                                CREATE ACCOUNT
                            </Button>
                        ) : (
                            <Button
                                onClick={handleNext}
                                className={step === 1 ? "w-full flex justify-center items-center" : "ml-auto"}
                                fullWidth={step === 1}
                            >
                                CONTINUE <ArrowRight className="w-4 h-4 ml-2" />
                            </Button>
                        )}
                    </div>
                )}
                </Card>
            </motion.div>
            
            {step === 1 && (
                <div className="mt-6 text-center relative z-10">
                    <button 
                        onClick={() => onToggleLogin(userId)}
                        className="text-sm font-bold text-text-secondary hover:text-text-primary transition-colors cursor-pointer group"
                    >
                        Already have an account? <span className="text-brand-primary group-hover:text-[#FDE047] transition-colors">Log In</span>
                    </button>
                </div>
            )}
        </AuthLayout>
    );
}
