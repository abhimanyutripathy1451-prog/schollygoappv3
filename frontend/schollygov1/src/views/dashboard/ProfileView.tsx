import { onlineFetch } from '../../config/api';
import React, { useState, useEffect, useRef } from 'react';
import { User, Phone, GraduationCap, Edit2, Shield, Trophy, Zap, ShieldCheck, Check, ArrowRight, ArrowLeft, Stars, Copy } from 'lucide-react';
import { getRankTitle } from '../../utils/gamification';
import { useAuthStore } from '../../stores/auth';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { PinInput } from '../../components/ui/PinInput';
import { Badge } from '../../components/ui/Badge';
import { AvatarContainer } from '../../components/ui/AvatarContainer';
import { MidnightSkeleton } from '../../components/ui/MidnightSkeleton';
import { isMobileNumber } from '../../utils/authForms';
import { AccountSecurity } from './AccountSecurity';
import { useDeferUpdate } from '../../components/ui/PwaUpdates';

interface ProfileViewProps {
    apiBase: string;
    onNavigate?: (route: string) => void;
    isSigningOut: boolean;
    onSignOut: () => void;
    onPinChanged: (username: string) => void;
}

export default function ProfileView({ apiBase, onNavigate, isSigningOut, onSignOut, onPinChanged }: ProfileViewProps) {
    const { user: authUser, updateUser, authenticatedFetch } = useAuthStore();
    const [profile, setProfile] = useState<any>(null);
    const [isLoading, setIsLoading] = useState(true);
    
    // Edit Mode State
    const [isEditing, setIsEditing] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const savePending = useRef(false);
    const [emailError, setEmailError] = useState('');
    const [errorMsg, setErrorMsg] = useState('');
    const [successMsg, setSuccessMsg] = useState('');
    const [isEditingMobile, setIsEditingMobile] = useState(false);
    const [isSavingMobile, setIsSavingMobile] = useState(false);
    useDeferUpdate(isEditing || isEditingMobile || isSaving || isSavingMobile);
    const [newMobile, setNewMobile] = useState('');
    const [currentPin, setCurrentPin] = useState('');
    const [mobileError, setMobileError] = useState('');
    const [mobileSaved, setMobileSaved] = useState(false);
    const [mobileAvailability, setMobileAvailability] = useState<{ value: string; status: 'available' | 'taken' | 'unavailable' | 'limited' } | null>(null);
    const availability = mobileAvailability?.value === newMobile ? mobileAvailability.status : null;
    const checkingMobile = isEditingMobile && isMobileNumber(newMobile) && newMobile !== profile?.mobile && !availability;
    
    // Focus Management Ref
    const fullNameInputRef = useRef<HTMLInputElement>(null);

    // Form state
    const [formData, setFormData] = useState({
        name: '',
        school: '',
        avatarSeed: '',
        email: '',
    });

    // Step Wizard State
    const [currentStep, setCurrentStep] = useState(1);
    const shouldReduceMotion = useReducedMotion();
    
    const stepMotion = shouldReduceMotion
        ? { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { duration: 0.15 } }
        : { initial: { opacity: 0, x: 30 }, animate: { opacity: 1, x: 0 }, exit: { opacity: 0, x: -30 }, transition: { type: 'spring' as const, stiffness: 300, damping: 25 } };

    // Copy state
    const [copied, setCopied] = useState(false);

    useEffect(() => {
        const controller = new AbortController();
        const fetchProfile = async () => {
            try {
                const response = await authenticatedFetch(`${apiBase}/auth/profile`, { signal: controller.signal });
                if (!response.ok) throw new Error("Failed to load profile");
                const data = await response.json();
                if (controller.signal.aborted) return;
                if (!data?.id || data.id !== authUser?.id) throw new Error('Invalid profile response');
                setProfile(data);
                setFormData({
                    name: data.full_name || '',
                    school: data.school_name || '',
                    avatarSeed: data.avatar_seed || '',
                    email: data.email || '',
                });
            } catch {
                if (controller.signal.aborted) return;
                setErrorMsg('Unable to connect to the server. Some details may be unavailable.');
                // graceful degraded state
                const degradedProfile = {
                   full_name: authUser?.fullName || '',
                   username: authUser?.username || '',
                   curriculum_code: authUser?.curriculum_code || '',
                   grade: authUser?.grade || '',
                   avatar_seed: authUser?.avatar || '',
                   avatar_url: authUser?.avatar_url || '',
                   total_xp: authUser?.xp || 0,
                   mobile: authUser?.mobile || ''
                };
                setProfile(degradedProfile);
                setFormData({
                    name: degradedProfile.full_name,
                    school: '',
                    avatarSeed: degradedProfile.avatar_seed,
                    email: '',
                });
            } finally {
                if (!controller.signal.aborted) setIsLoading(false);
            }
        };

        void fetchProfile();
        return () => controller.abort();
    }, [authUser?.id, apiBase, authenticatedFetch]);

    useEffect(() => {
        if (!isEditingMobile || !isMobileNumber(newMobile) || newMobile === profile?.mobile) return;
        const controller = new AbortController();
        const timer = window.setTimeout(async () => {
            try {
                const response = await onlineFetch(`${apiBase}/auth/check-mobile?mobile=${encodeURIComponent(newMobile)}`, {
                    cache: 'no-store',
                    signal: controller.signal
                });
                const data = response.ok ? await response.json() : null;
                if (controller.signal.aborted) return;
                const status = response.status === 429 ? 'limited'
                    : data?.available === true ? 'available' : data?.available === false ? 'taken' : 'unavailable';
                setMobileAvailability({ value: newMobile, status });
            } catch {
                if (!controller.signal.aborted) setMobileAvailability({ value: newMobile, status: 'unavailable' });
            }
        }, 400);
        return () => {
            controller.abort();
            window.clearTimeout(timer);
        };
    }, [apiBase, isEditingMobile, newMobile, profile?.mobile]);

    const handleEditToggle = () => {
        setEmailError('');
        const newEditState = !isEditing;
        setIsEditing(newEditState);
        if (newEditState) {
            // Jump to step 1 automatically when entering edit mode if not already there
            if (currentStep !== 1) setCurrentStep(1);
            setTimeout(() => {
                fullNameInputRef.current?.focus();
            }, 100);
        } else {
            // Reset form data on cancel
            setFormData({
                name: profile.full_name || '',
                school: profile.school_name || '',
                avatarSeed: profile.avatar_seed || '',
                email: profile.email || '',
            });
            setErrorMsg('');
        }
    };

    const handleSave = async () => {
        if (savePending.current || !authUser || profile?.id !== authUser.id) return;
        const changes: Record<string, string | null> = {};
        const name = formData.name.trim();
        const school = formData.school.trim();
        const email = formData.email.trim();
        if (name !== (profile.full_name || '')) changes.full_name = name;
        if (school !== (profile.school_name || '')) changes.school_name = school || null;
        if (formData.avatarSeed !== (profile.avatar_seed || '')) changes.avatar_seed = formData.avatarSeed || null;
        if (email !== (profile.email || '')) changes.email = email || null;
        if (Object.keys(changes).length === 0) {
            setIsEditing(false);
            setErrorMsg('');
            return;
        }
        if ('full_name' in changes && (name.length < 3 || name.length > 100)) { setErrorMsg('Full name must be 3–100 characters.'); return; }
        if ('school_name' in changes && school.length > 150) { setErrorMsg('School name must be at most 150 characters.'); return; }
        if ('avatar_seed' in changes && formData.avatarSeed.length > 255) { setErrorMsg('Avatar value is too long.'); return; }
        if ('email' in changes && email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) { setEmailError('Enter a valid email address.'); return; }
        savePending.current = true;
        setEmailError('');
        setIsSaving(true);
        setErrorMsg('');
        setSuccessMsg('');

        try {
            const response = await authenticatedFetch(`${apiBase}/auth/profile`, {
                method: 'PATCH',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(changes)
            });

            if (!response.ok) {
                setErrorMsg(response.status === 403 ? 'You do not have permission to edit this profile.'
                    : response.status === 422 ? 'Check the profile details and try again.'
                    : response.status === 429 ? 'Too many attempts. Wait before trying again.'
                    : 'Could not update your profile. Please try again.');
                return;
            }

            const result = await response.json().catch(() => null);
            const data = result?.user;
            if (data?.id !== authUser.id || Object.entries(changes).some(([field, value]) =>
                field === 'avatar_seed' ? typeof data.avatar_url !== 'string' : data[field] !== value)) {
                setErrorMsg('Could not confirm the update. Reload your profile before trying again.');
                return;
            }
            setProfile(data);
            setFormData({
                name: data.full_name || '',
                school: data.school_name || '',
                avatarSeed: data.avatar_seed || '',
                email: data.email || '',
            });
            updateUser({
                ...(data.full_name !== undefined ? { fullName: data.full_name } : {}),
                ...(data.avatar_seed !== undefined ? { avatar: data.avatar_seed } : {}),
                ...(data.avatar_url !== undefined ? { avatar_url: data.avatar_url } : {}),
                ...(data.curriculum_code !== undefined ? { curriculum_code: data.curriculum_code } : {}),
                ...(data.grade !== undefined ? { grade: data.grade } : {})
            });
            setIsEditing(false);
            setSuccessMsg('Awesome! Your profile is updated! 🌟');
            setTimeout(() => setSuccessMsg(''), 3000);
        } catch {
            setErrorMsg('Could not confirm the update. Check your connection and reload your profile before retrying.');
        } finally {
            savePending.current = false;
            setIsSaving(false);
        }
    };

    const closeMobileEditor = () => {
        setIsEditingMobile(false);
        setNewMobile('');
        setMobileAvailability(null);
        setCurrentPin('');
        setMobileError('');
    };

    const saveMobile = async (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (savePending.current || !authUser || profile?.id !== authUser.id) return;
        if (!isMobileNumber(newMobile)) {
            setMobileError('Enter 10 digits starting with 6, 7, 8, or 9.');
            return;
        }
        if (newMobile === profile.mobile) {
            setMobileError('Enter a different mobile number.');
            return;
        }
        if (checkingMobile) {
            setMobileError('Wait for the mobile availability check to finish.');
            return;
        }
        if (availability === 'taken') {
            setMobileError('That mobile number is already registered.');
            return;
        }
        if (!/^[0-9]{6}$/.test(currentPin)) {
            setMobileError('Enter your current six-digit PIN.');
            return;
        }

        savePending.current = true;
        setIsSavingMobile(true);
        setMobileError('');
        try {
            const response = await authenticatedFetch(`${apiBase}/auth/profile`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ mobile: newMobile, current_pin: currentPin })
            }, true);
            if (!response.ok) {
                setMobileError(response.status === 409 ? 'That mobile number is already registered.'
                    : response.status === 401 ? 'Check your current PIN and try again.'
                    : response.status === 403 ? 'You do not have permission to change this mobile number.'
                    : response.status === 422 ? 'Check the mobile number and current PIN.'
                    : response.status === 429 ? 'Too many attempts. Wait before trying again.'
                    : 'Could not confirm the mobile change. Reload your profile before retrying.');
                return;
            }
            const result = await response.json().catch(() => null);
            if (result?.user?.id !== authUser.id || result.user.mobile !== newMobile) {
                setMobileError('Could not confirm the mobile change. Reload your profile before retrying.');
                return;
            }
            setProfile(result.user);
            updateUser({ mobile: result.user.mobile });
            setMobileSaved(true);
            closeMobileEditor();
        } catch {
            setMobileError('Could not confirm the mobile change. Check your connection and reload your profile before retrying.');
        } finally {
            savePending.current = false;
            setCurrentPin('');
            setIsSavingMobile(false);
        }
    };

    if (isLoading) {
        return (
            <div className="flex h-screen items-center justify-center bg-bg-app p-8">
                <MidnightSkeleton className="w-full max-w-5xl h-64" />
            </div>
        );
    }

    if (!profile) {
        return (
            <div className="p-8 max-w-xl mx-auto text-center mt-20">
                <p className="text-semantic-error font-bold text-xl">Oops! Could not load profile information. 🙈</p>
            </div>
        );
    }

    return (
        <div className="flex flex-col w-full min-h-full font-sans text-white relative z-10 bg-bg-app">
            {/* Mobile Header */}
            <header className="md:hidden flex items-center justify-between p-4 sticky top-0 bg-deep-space/90 backdrop-blur-md z-30 border-b border-white/5">
                <div className="flex items-center gap-3">
                    {onNavigate && (
                        <button onClick={() => onNavigate('dashboard')} className="text-text-secondary hover:text-white transition-colors p-1 -ml-1 cursor-pointer active:scale-95">
                            <ArrowLeft className="w-6 h-6" />
                        </button>
                    )}
                    <div className="flex items-center gap-2">
                        <div className="w-8 h-8 bg-bg-surface rounded-lg flex items-center justify-center border border-brand-primary/30 text-brand-primary">
                            <User className="w-4 h-4" />
                        </div>
                        <span className="font-black text-lg text-white">Profile</span>
                    </div>
                </div>
            </header>

            <div className="p-4 pb-20 md:p-8 max-w-3xl mx-auto w-full flex-1 space-y-8 relative">
            
            {/* Global Notifications */}
            <AnimatePresence>
                {errorMsg && (
                    <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="bg-semantic-error/10 border border-semantic-error/50 text-semantic-error p-4 rounded-xl font-bold flex items-center gap-3">
                        <Shield className="w-5 h-5 flex-shrink-0" />
                        {errorMsg}
                    </motion.div>
                )}
                
                {successMsg && (
                    <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="bg-semantic-success/10 border border-semantic-success/50 text-semantic-success p-4 rounded-xl font-bold flex items-center gap-3">
                        <Check className="w-5 h-5 flex-shrink-0" />
                        {successMsg}
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Header Section: The Player Card */}
            <motion.div 
                initial={{ opacity: 0, y: -20 }}
                animate={{ opacity: 1, y: 0 }}
                className="mb-10"
            >
                <Card variant="gamified" className="p-6">
                    <div className="flex flex-col sm:flex-row items-center gap-6">
                        <button 
                            onClick={() => {
                                if (isEditing) {
                                    const randomSeed = Math.random().toString(36).substring(7);
                                    setFormData({ ...formData, avatarSeed: randomSeed });
                                }
                            }}
                            className={`relative rounded-full focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-primary ${isEditing ? 'cursor-pointer hover:opacity-80' : 'cursor-default'}`}
                            disabled={!isEditing}
                        >
                            <AvatarContainer 
                                size="lg"
                                src={profile.avatar_url || authUser?.avatar_url || undefined}
                                alt={profile.username}
                            />
                            {isEditing && (
                                <div className="absolute bottom-0 right-0 bg-brand-primary text-bg-app p-1.5 rounded-full border-2 border-bg-surface shadow-md">
                                    <Edit2 className="w-4 h-4" />
                                </div>
                            )}
                        </button>
                        {isEditing && formData.avatarSeed !== (profile.avatar_seed || '') && (
                            <p className="text-xs text-text-secondary">Avatar will update after you save.</p>
                        )}
                        
                        <div className="flex-1 text-center sm:text-left">
                            <h2 className="text-2xl font-black text-brand-primary tracking-tight mb-1">@{profile.username}</h2>
                            <p className="text-sm font-medium text-text-secondary mb-4">{profile.full_name}</p>
                            
                            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-3">
                                {(profile.level || profile.computed_level) && <Badge variant="rank" className="flex items-center gap-1">
                                    <Trophy className="w-3 h-3" />
                                    {getRankTitle(profile.level || profile.computed_level)}
                                </Badge>}
                                {typeof profile.total_xp === 'number' && <Badge variant="primary" className="flex items-center gap-1">
                                    <Zap className="w-3 h-3" />
                                    {profile.total_xp} XP
                                </Badge>}
                                {profile.roll_number && <Badge variant="milestone" className="flex items-center gap-1">
                                    ID: {profile.roll_number}
                                </Badge>}
                            </div>
                        </div>
                    </div>
                </Card>
            </motion.div>

            {/* Prominent Referral Code */}
            {profile.referral_code && <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-brand-primary/10 border-2 border-brand-primary/30 rounded-2xl p-6 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-[0_0_20px_rgba(250,204,21,0.08)]"
            >
                <div className="text-center sm:text-left">
                    <p className="text-xs font-black text-brand-primary uppercase tracking-widest mb-1 flex items-center gap-2 justify-center sm:justify-start">
                        <Zap className="w-4 h-4" /> Your Referral Key
                    </p>
                    <p className="text-sm font-medium text-text-secondary">Invite friends to SchollyGo and earn bonus XP!</p>
                </div>
                <div className="flex items-center gap-2 w-full sm:w-auto mt-4 sm:mt-0">
                    <div className="bg-bg-app border-2 border-brand-primary/50 text-brand-primary rounded-xl px-6 py-3 font-mono font-black text-xl tracking-widest shadow-inner relative overflow-hidden group select-all cursor-text flex-1 text-center sm:text-left">
                        <div className="absolute inset-0 bg-brand-primary/10 translate-y-full group-hover:translate-y-0 transition-transform"></div>
                        <span className="relative z-10">{profile.referral_code}</span>
                    </div>
                    {profile.referral_code && (
                        <Button 
                            variant="primary" 
                            className="h-full min-h-[52px] px-4"
                            onClick={() => {
                                navigator.clipboard.writeText(profile.referral_code);
                                setCopied(true);
                                setTimeout(() => setCopied(false), 2000);
                            }}
                        >
                            {copied ? <Check className="w-5 h-5" /> : <Copy className="w-5 h-5" />}
                        </Button>
                    )}
                </div>
            </motion.div>}

            {/* Step Wizard Container */}
            <Card variant="default" className="p-0 overflow-hidden flex flex-col min-h-[400px]">
                {/* Steps Header */}
                <div className="p-6 border-b border-border-subtle/50 flex items-center justify-between bg-bg-surface-elevated/20">
                    <div className="flex items-center gap-3">
                        <div className="w-12 h-12 bg-bg-surface-elevated border border-border-subtle rounded-2xl flex items-center justify-center shadow-inner">
                            {currentStep === 1 && <GraduationCap className="w-6 h-6 text-brand-primary" />}
                            {currentStep === 2 && <User className="w-6 h-6 text-brand-primary" />}
                            {currentStep === 3 && <ShieldCheck className="w-6 h-6 text-brand-primary" />}
                        </div>
                        <div>
                            <h2 className="text-xl font-black text-text-primary tracking-wide">
                                {currentStep === 1 && "Academic Info"}
                                {currentStep === 2 && "Contact Details"}
                                {currentStep === 3 && "Account & Security"}
                            </h2>
                            <p className="text-sm font-semibold text-text-secondary">
                                Step {currentStep} of 3
                            </p>
                        </div>
                    </div>
                    <div className="flex gap-1.5 hidden sm:flex">
                        {[1, 2, 3].map(i => (
                            <div key={i} className={`h-2.5 rounded-full transition-all duration-300 ${i === currentStep ? 'w-8 bg-brand-primary shadow-[0_0_10px_rgba(250,204,21,0.5)]' : i < currentStep ? 'w-2.5 bg-brand-primary/50' : 'w-2.5 bg-border-subtle'}`} />
                        ))}
                    </div>
                </div>

                {/* Step Content */}
                <div className="flex-1 p-6 relative overflow-x-hidden">
                    <AnimatePresence mode="wait">
                        {currentStep === 1 && (
                            <motion.div key="step1" {...stepMotion} className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                <div className="md:col-span-2">
                                    <Input 
                                        ref={fullNameInputRef}
                                        label="Student's Full Name"
                                        icon={<User className="w-4 h-4" />}
                                        value={isEditing ? formData.name : profile.full_name}
                                        onChange={(e) => setFormData({...formData, name: e.target.value})}
                                        disabled={!isEditing}
                                        placeholder="Your full name"
                                    />
                                </div>

                                {(profile.curriculum_name || profile.curriculum_code) && <Input
                                    label="Curriculum"
                                    icon={<Stars className="w-4 h-4" />}
                                    value={profile.curriculum_name || profile.curriculum_code}
                                    disabled={true}
                                    readOnly
                                />}

                                {profile.grade && <Input
                                    label="Grade"
                                    icon={<Trophy className="w-4 h-4" />}
                                    value={`Class ${profile.grade}`}
                                    disabled={true}
                                    readOnly
                                />}

                                <div className="md:col-span-2">
                                    <Input 
                                        label="School Name"
                                        icon={<GraduationCap className="w-4 h-4" />}
                                        value={isEditing ? formData.school : (profile.school_name || "Not Specified")}
                                        onChange={(e) => setFormData({...formData, school: e.target.value})}
                                        disabled={!isEditing}
                                        placeholder="Where do you study?"
                                    />
                                </div>
                                <div className="md:col-span-2">
                                    <Input
                                        label="Email (Optional)"
                                        type="email"
                                        value={isEditing ? formData.email : (profile.email || '')}
                                        onChange={event => {
                                            setFormData({ ...formData, email: event.target.value });
                                            setEmailError('');
                                        }}
                                        errorText={isEditing ? emailError : undefined}
                                        disabled={!isEditing}
                                        placeholder="Your email address"
                                    />
                                </div>
                            </motion.div>
                        )}

                        {currentStep === 2 && (
                            <motion.div key="step2" {...stepMotion} className="space-y-6">
                                <Input 
                                    label="Registered Mobile Number"
                                    icon={<Phone className="w-4 h-4" />}
                                    value={profile.mobile || ''}
                                    disabled={true}
                                    readOnly
                                    placeholder="Mobile number"
                                    helperText="Your registered contact number."
                                />
                                {mobileSaved && <p role="status" className="text-sm text-semantic-success">Mobile number updated.</p>}
                                {isEditingMobile ? (
                                    <form onSubmit={saveMobile} className="space-y-4" noValidate>
                                        <Input id="newProfileMobile" label="New mobile number" type="tel" inputMode="numeric"
                                            autoComplete="tel-national" required disabled={isSavingMobile}
                                            helperText="Enter 10 digits without +91." value={newMobile}
                                            errorText={availability === 'taken' ? 'That mobile number is already registered.'
                                                : newMobile && !isMobileNumber(newMobile) ? 'Enter 10 digits starting with 6, 7, 8, or 9.' : undefined}
                                            onChange={event => {
                                                setNewMobile(event.target.value);
                                                setMobileAvailability(null);
                                                setMobileError('');
                                            }} />
                                        <div role="status" className="text-sm text-text-secondary">
                                            {checkingMobile ? 'Checking mobile availability…'
                                                : availability === 'available' ? 'Mobile number is available.'
                                                : availability === 'limited' ? 'The availability check is rate-limited. The server will check when you save.'
                                                : availability === 'unavailable' ? 'Availability could not be checked. The server will check when you save.' : ''}
                                        </div>
                                        <PinInput id="profileMobilePin" label="Current PIN" required disabled={isSavingMobile}
                                            value={currentPin} onChange={value => {
                                                setCurrentPin(value);
                                                setMobileError('');
                                            }} />
                                        {mobileError && <p role="alert" className="text-sm text-semantic-error">{mobileError}</p>}
                                        <div className="flex flex-wrap gap-2">
                                            <Button type="submit" isLoading={isSavingMobile} disabled={checkingMobile || availability === 'taken'}>Save Mobile Number</Button>
                                            <Button type="button" variant="secondary" disabled={isSavingMobile} onClick={closeMobileEditor}>Cancel</Button>
                                        </div>
                                    </form>
                                ) : (
                                    <Button type="button" variant="secondary" disabled={isEditing} onClick={() => {
                                        setMobileSaved(false);
                                        setIsEditingMobile(true);
                                    }}>Change Mobile Number</Button>
                                )}
                            </motion.div>
                        )}

                        {currentStep === 3 && (
                            <motion.div key="step3" {...stepMotion} className="space-y-6">
                                <Input 
                                    label="Username"
                                    icon={<span className="font-black text-xs text-text-muted">@</span>}
                                    value={profile.username}
                                    disabled={true}
                                    readOnly
                                    helperText="Your permanent sign-in identifier."
                                />

                                <AccountSecurity apiBase={apiBase} username={profile.username || authUser?.username || ''}
                                    isSigningOut={isSigningOut} onSignOut={onSignOut} onPinChanged={onPinChanged} />
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>

                {/* Footer Navigation */}
                <div className={`p-4 border-t border-border-subtle/30 bg-bg-surface flex items-center ${currentStep === 1 ? 'justify-center' : 'justify-between'}`}>
                    {currentStep > 1 && (
                        <button
                            type="button"
                            disabled={isSavingMobile}
                            onClick={() => { closeMobileEditor(); setCurrentStep(prev => prev - 1); }}
                            className="flex items-center gap-2 text-text-secondary hover:text-text-primary transition-colors cursor-pointer font-bold text-sm rounded-md px-2 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/60 focus-visible:ring-offset-1 focus-visible:ring-offset-bg-surface"
                        >
                            <ArrowLeft className="w-4 h-4" />
                            Back
                        </button>
                    )}
                    
                    {currentStep < 3 && (
                        <Button
                            variant="primary"
                            size="sm"
                            disabled={isSavingMobile}
                            onClick={() => { closeMobileEditor(); setCurrentStep(prev => prev + 1); }}
                            className={currentStep === 1 ? 'w-full' : 'ml-auto'}
                        >
                            CONTINUE <ArrowRight className="w-4 h-4 ml-2" />
                        </Button>
                    )}
                </div>
            </Card>

            {/* Edit Actions below the wizard */}
            <div className="flex flex-col sm:flex-row justify-end gap-4 pt-4">
                {!isEditing ? (
                    <Button 
                        variant="primary"
                        onClick={handleEditToggle}
                        disabled={isEditingMobile}
                    >
                        <Edit2 className="w-4 h-4 mr-2" /> Edit Profile
                    </Button>
                ) : (
                    <>
                        <Button 
                            variant="secondary"
                            onClick={() => {
                                setIsEditing(false);
                                setFormData({
                                    name: profile.full_name || '',
                                    school: profile.school_name || '',
                                    avatarSeed: profile.avatar_seed || '',
                                    email: profile.email || '',
                                });
                                setErrorMsg('');
                            }}
                            disabled={isSaving}
                            className="order-2 sm:order-1"
                        >
                            Cancel
                        </Button>
                        <Button 
                            variant="primary"
                            onClick={handleSave}
                            isLoading={isSaving}
                            disabled={isSaving}
                            className="order-1 sm:order-2"
                        >
                            Save Changes
                        </Button>
                    </>
                )}
            </div>


        </div>
        </div>
    );
}
