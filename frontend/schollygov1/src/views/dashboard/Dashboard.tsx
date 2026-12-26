import { API_BASE } from '../../config/api';
import React, { useState, useEffect, useMemo } from 'react';
import { useAuthStore } from '../../stores/auth';
import { Logo } from '../../components/ui/Logo';
import { SubjectCard, User } from '../../types';
import {
    Zap, Flame, BookOpen, ScrollText,
    Calculator, FlaskConical, Clock, AlertTriangle, Check, Calendar, Target,
    Shield, Trophy, Hexagon, Star, Swords, ChevronLeft, ChevronRight, Sparkles
} from 'lucide-react';
import { getRankTitle } from '../../utils/gamification';
import { DynamicNoticeBoard } from '../../components/ui/DynamicNoticeBoard';
import { LearningCard, NO_QUESTIONS } from '../../components/ui/LearningCard';
import { StatStrip } from '../../components/ui/StatStrip';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { AvatarContainer } from '../../components/ui/AvatarContainer';
import { MidnightSkeleton } from '../../components/ui/MidnightSkeleton';
import { useReducedMotion, motion } from 'motion/react';
import { recentAccuracyLabel, lifetimeAccuracyLabel } from '../../utils/accuracy';

interface DashboardProps {
    apiBase?: string;
    onNavigate: (route: string, data?: any) => void;
}

export interface UnifiedNotice {
    id: string;
    message: string;
    priority: number;
    sticky: boolean;
    icon?: React.ReactNode | string;
    action_cta?: string;
    action_url?: string;
    isBackend?: boolean;
}

export default function Dashboard({ apiBase = API_BASE, onNavigate }: DashboardProps) {
    const { user: authUser, updateUser, authenticatedFetch } = useAuthStore();
    const shouldReduceMotion = useReducedMotion();

    const [subjects, setSubjects] = useState<SubjectCard[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [fetchError, setFetchError] = useState<string | null>(null);
    const [dashboardGreeting, setDashboardGreeting] = useState<any>(null);
    const [curriculum, setCurriculum] = useState<any>(null);
    const [overallProgress, setOverallProgress] = useState<any>(null);
    const [rewards, setRewards] = useState<any>(null);
    const [activeNotice, setActiveNotice] = useState<any>(null);
    const [dismissedNoticeIds, setDismissedNoticeIds] = useState(() => new Set<string>());

    const fetchDashboard = async () => {
        setIsLoading(true);
        setFetchError(null);

        try {
            const res = await authenticatedFetch(`${apiBase}/dashboard`, {
                headers: { 'x-local-hour': String(new Date().getHours()) },
                signal: AbortSignal.timeout(10000)
            });

            if (!res.ok) {
                throw new Error(`Server responded with ${res.status}`);
            }

            const data = await res.json();
            if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Unexpected dashboard response');
            const items: any[] = data.subjects;
            if (!Array.isArray(items)) throw new Error('Unexpected dashboard subjects');
            setDashboardGreeting(data.greeting || null);
            setCurriculum(data.curriculum || null);
            setOverallProgress(data.overall_progress || null);
            setRewards(data.rewards || null);
            setActiveNotice(data.active_notice || null);
            updateUser({
                ...(data.greeting?.display_name !== undefined ? { fullName: data.greeting.display_name } : {}),
                ...(data.greeting?.username !== undefined ? { username: data.greeting.username } : {}),
                ...(data.greeting?.avatar_url !== undefined ? { avatar_url: data.greeting.avatar_url } : {}),
                ...(data.curriculum?.code !== undefined ? { curriculum_code: data.curriculum.code } : {}),
                ...(data.curriculum?.grade !== undefined ? { grade: data.curriculum.grade } : {}),
                ...(data.rewards?.total_xp !== undefined ? { xp: data.rewards.total_xp } : {}),
                ...(data.rewards?.current_streak !== undefined ? { streak: data.rewards.current_streak } : {})
            });
            setSubjects(items.map((s) => {
                let translations = s.name_translations || {};
                if (typeof translations === 'string') {
                    try { translations = JSON.parse(translations); } catch { translations = {}; }
                }
                return {
                    id: s.code,
                    has_questions: s.has_questions,
                    name: s.name || translations.en || 'Subject',
                    name_translations: translations,
                    icon: s.icon_class,
                    progress: Number(s.progress ?? 0),
                    chapters_completed: s.chapters_completed == null ? undefined : Number(s.chapters_completed),
                    total_chapters: s.total_chapters == null ? undefined : Number(s.total_chapters),
                    total_xp: s.total_xp == null ? undefined : Number(s.total_xp),
                    curriculum_medium: s.curriculum_medium,
                    accuracy: s.accuracy,
                    learning_analytics: s.learning_analytics,
                };
            }));
        } catch (err: any) {
            setFetchError('Unable to load the dashboard. Please try again later.');
            setSubjects([]);
        } finally {
            setIsLoading(false);
        }
    };


    const handleDismissNotice = async (notice: UnifiedNotice) => {
        const newDismissed = new Set(dismissedNoticeIds);
        newDismissed.add(notice.id);
        setDismissedNoticeIds(newDismissed);
        setCurrentNoticeIdx(0); // Safely reset index

        if (notice.isBackend) setActiveNotice(null);
    };

    useEffect(() => {
        fetchDashboard();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [authUser?.id]);

    // Backend's Gamification Math Engine comes mapped directly from profile
    const player = useMemo(() => {
        const currentXp = rewards?.total_xp ?? authUser?.xp ?? 0;
        const displayId = dashboardGreeting?.display_name || authUser?.fullName || authUser?.username || 'Player';
        const playerAvatarUrl = dashboardGreeting?.avatar_url || authUser?.avatar_url || '';
        const xpInLevel = rewards?.xp_within_rank ?? currentXp;
        const targetXp = rewards?.next_rank_xp ?? 0;
        const computedProgress = targetXp > 0 ? Math.min(100, Math.max(0, (xpInLevel / targetXp) * 100)) : 0;

        return {
            id: displayId,
            avatar: playerAvatarUrl,
            level: rewards?.rank_level ?? authUser?.level ?? 1,
            rankTitle: rewards?.rank_title || getRankTitle(rewards?.rank_level || authUser?.level || 1),
            xp: currentXp,
            nextLevelXp: targetXp,
            xpWithinLevel: xpInLevel,
            progress: computedProgress,
            streak: rewards?.current_streak ?? authUser?.streak ?? 0,
        };
    }, [dashboardGreeting, rewards, authUser]);

    const [animatedProgress, setAnimatedProgress] = useState(0);

    useEffect(() => {
        // Reset to 0 when unmounted, but here we just animate up when player.progress changes
        const timer = setTimeout(() => {
            setAnimatedProgress(player.progress);
        }, 100);
        return () => clearTimeout(timer);
    }, [player.progress]);

    const averageMastery = useMemo(() => {
        if (overallProgress?.average_mastery !== undefined) return Number(overallProgress.average_mastery);
        if (!subjects || subjects.length === 0) return 0;
        return Math.round(subjects.reduce((acc, sub) => acc + (sub.progress || 0), 0) / subjects.length);
    }, [subjects, overallProgress]);

    const localGreeting = useMemo(() => {
        const hour = new Date().getHours();
        if (hour < 12) return { text: "Good morning", icon: "☀️" };
        if (hour < 18) return { text: "Good afternoon", icon: "✨" };
        return { text: "Good evening", icon: "🌙" };
    }, []);
    const greeting = { text: dashboardGreeting?.text || localGreeting.text, icon: localGreeting.icon };

    const firstAvailableSubject = useMemo(
        () => subjects.find((s) => s.has_questions !== false),
        [subjects]
    );

    const unifiedQueue = useMemo(() => {
        const queue: UnifiedNotice[] = [];

        // Priority 1: Backend Notice
        if (activeNotice && !dismissedNoticeIds.has(activeNotice.id || 'backend_notice')) {
            queue.push({
                id: activeNotice.id || 'backend_notice',
                message: activeNotice.message,
                priority: 1,
                sticky: true,
                icon: activeNotice.icon,
                action_cta: activeNotice.action_cta,
                action_url: activeNotice.action_url,
                isBackend: true
            });
        }

        // Priority 2: Student-specific streak / practice reminder
        if (player.streak === 0 && !dismissedNoticeIds.has('student_streak_reminder')) {
            queue.push({
                id: 'student_streak_reminder',
                message: 'Complete a quick practice session today to start your daily streak!',
                priority: 2,
                sticky: false,
                icon: '🔥',
                action_cta: firstAvailableSubject ? 'Practice Now' : undefined,
                action_url: firstAvailableSubject ? 'chapterview' : undefined,
            });
        }

        return queue.sort((a, b) => a.priority - b.priority);
    }, [activeNotice, dismissedNoticeIds, player.streak, firstAvailableSubject]);

    const [currentNoticeIdx, setCurrentNoticeIdx] = useState(0);
    const [isNoticePaused, setIsNoticePaused] = useState(false);

    const [heroSlideIdx, setHeroSlideIdx] = useState(0);
    const [isHeroPaused, setIsHeroPaused] = useState(false);

    const heroSlides = useMemo(() => {
        const questSlide = player.xp === 0
            ? {
                id: 'quest-start',
                eyebrow: 'Featured Quest',
                title: 'Welcome to the Arena! 🏟️',
                description: 'Your learning journey begins now. Start practicing to earn your first XP and unlock ranks.',
                cta: 'Start Your First Quest →',
                onAction: () => firstAvailableSubject
                    ? onNavigate('chapterview', firstAvailableSubject.id)
                    : onNavigate('dashboard'),
                icon: <Target className="w-10 h-10 text-brand-primary relative z-10" />,
                bgIcon: <Target className="md:hidden absolute -right-4 top-1/2 -translate-y-1/2 w-32 h-32 text-brand-primary opacity-5 pointer-events-none" />,
            }
            : {
                id: 'quest-continue',
                eyebrow: 'Featured Quest',
                title: 'Keep Grinding!',
                description: 'Conquer a new topic today to keep your momentum going and earn bonus XP!',
                cta: 'Jump into Practice →',
                onAction: () => firstAvailableSubject
                    ? onNavigate('chapterview', firstAvailableSubject.id)
                    : onNavigate('dashboard'),
                icon: <Target className="w-10 h-10 text-brand-primary relative z-10" />,
                bgIcon: <Target className="md:hidden absolute -right-4 top-1/2 -translate-y-1/2 w-32 h-32 text-brand-primary opacity-5 pointer-events-none" />,
            };

        const productUpdates = [
            {
                id: 'update-analytics',
                eyebrow: "What's New",
                title: 'Track Recent & Lifetime Accuracy 📊',
                description: 'Every subject, chapter, and topic card now shows your recent accuracy, lifetime accuracy, practices, and proficiency.',
                cta: 'View Progress →',
                onAction: () => onNavigate('analytics'),
                icon: <Sparkles className="w-10 h-10 text-brand-primary relative z-10" />,
                bgIcon: <Sparkles className="md:hidden absolute -right-4 top-1/2 -translate-y-1/2 w-32 h-32 text-brand-primary opacity-5 pointer-events-none" />,
            },
            {
                id: 'update-ongoing',
                eyebrow: 'Product Update',
                title: 'Continuous Mastery, Your Pace 🚀',
                description: 'Practice any topic as many times as you like—build your proficiency and earn XP with every session.',
                cta: 'Explore Subjects →',
                onAction: () => firstAvailableSubject
                    ? onNavigate('chapterview', firstAvailableSubject.id)
                    : onNavigate('dashboard'),
                icon: <Trophy className="w-10 h-10 text-brand-primary relative z-10" />,
                bgIcon: <Trophy className="md:hidden absolute -right-4 top-1/2 -translate-y-1/2 w-32 h-32 text-brand-primary opacity-5 pointer-events-none" />,
            },
        ];

        return [questSlide, ...productUpdates];
    }, [player.xp, firstAvailableSubject, onNavigate]);

    useEffect(() => {
        if (heroSlides.length <= 1 || isHeroPaused || shouldReduceMotion) return;
        const timer = setInterval(() => {
            setHeroSlideIdx((prev) => (prev + 1) % heroSlides.length);
        }, 6000);
        return () => clearInterval(timer);
    }, [heroSlides.length, isHeroPaused, shouldReduceMotion]);

    const activeHeroSlide = heroSlides[heroSlideIdx % heroSlides.length];

    const safeNoticeIdx = currentNoticeIdx >= unifiedQueue.length ? 0 : currentNoticeIdx;
    const currentNotice = unifiedQueue[safeNoticeIdx];

    useEffect(() => {
        if (unifiedQueue.length === 0 || isNoticePaused || currentNotice?.sticky) return;
        const interval = setInterval(() => {
            setCurrentNoticeIdx(prev => (prev + 1) >= unifiedQueue.length ? 0 : prev + 1);
        }, 4000); 
        return () => clearInterval(interval);
    }, [unifiedQueue.length, isNoticePaused, currentNotice?.sticky]);

    const getIcon = (iconStr: string | undefined, size = "w-6 h-6") => {
        if (!iconStr) return <BookOpen className={size} />;
        if (iconStr.includes('ph-')) return <i className={`${iconStr} text-2xl`}></i>;
        if (iconStr.includes('calculator')) return <Calculator className={size} />;
        if (iconStr.includes('flask')) return <FlaskConical className={size} />;
        if (iconStr.includes('book')) return <BookOpen className={size} />;
        if (iconStr.includes('scroll')) return <ScrollText className={size} />;
        if (iconStr.includes('clock')) return <Clock className={size} />;
        return <BookOpen className={size} />;
    };

    return (
        <div className="w-full min-h-screen bg-transparent font-sans text-white flex flex-col relative">
            <div className="p-4 pb-28 md:p-6 md:pl-20 max-w-7xl mx-auto space-y-5 w-full flex-1">
                {/* Greeting Section */}
                <div className="mt-1 mb-4">
                    {isLoading && !dashboardGreeting ? (
                        <div className="flex items-center gap-4">
                            <div className="flex flex-col gap-2">
                                <MidnightSkeleton className="h-8 w-48" />
                            </div>
                        </div>
                    ) : (
                        <div className="flex items-center gap-4">
                            <h2 className="text-2xl md:text-4xl flex flex-wrap items-center gap-x-2 gap-y-1 tracking-tight">
                                <span className="font-medium text-text-secondary">{greeting.text},</span>
                                <span className="font-black text-brand-primary drop-shadow-sm inline-block pb-1">
                                    {player.id.split(' ')[0]}
                                </span>
                                <span>{greeting.icon}</span>
                            </h2>
                        </div>
                    )}
                </div>

                {/* Dashboard Metrics Area */}
                {isLoading ? (
                    <div className="space-y-5">
                        <MidnightSkeleton className="w-full h-40 rounded-[2.5rem]" />
                        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                            <MidnightSkeleton className="col-span-2 md:col-span-1 h-24 rounded-[2.5rem]" />
                            <MidnightSkeleton className="h-24 rounded-[2.5rem]" />
                            <MidnightSkeleton className="h-24 rounded-[2.5rem]" />
                        </div>
                    </div>
                ) : fetchError ? (
                    <div role="alert" className="rounded-2xl border border-semantic-error/30 bg-semantic-error/10 p-5 text-semantic-error">{fetchError}</div>
                ) : (
                    <div className="space-y-5">
                        {/* Primary Daily Goal & Product Updates Slider */}
                        <Card
                            variant="gamified"
                            className="p-1 flex flex-col justify-between"
                            onMouseEnter={() => setIsHeroPaused(true)}
                            onMouseLeave={() => setIsHeroPaused(false)}
                        >
                            <div className="p-5 md:p-6 relative z-10 flex flex-col justify-between gap-4 overflow-hidden h-full">
                                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
                                    <div className="flex-1 relative z-10 min-w-0">
                                        <h3 className="text-brand-primary font-bold text-xs uppercase tracking-widest mb-1">
                                            {activeHeroSlide.eyebrow}
                                        </h3>
                                        <h4 className="text-xl md:text-2xl font-black text-white mb-2 leading-tight">
                                            {activeHeroSlide.title}
                                        </h4>
                                        <p className="text-sm text-text-secondary mb-4 line-clamp-2">
                                            {activeHeroSlide.description}
                                        </p>
                                        <Button
                                            size="sm"
                                            variant="primary"
                                            onClick={activeHeroSlide.onAction}
                                            className="shadow-[0_0_15px_rgba(250,204,21,0.2)]"
                                        >
                                            {activeHeroSlide.cta}
                                        </Button>
                                    </div>
                                    <div className="hidden md:flex shrink-0 items-center justify-center bg-bg-surface-elevated border-2 border-brand-primary/30 p-4 rounded-2xl shadow-inner relative overflow-hidden">
                                        {activeHeroSlide.icon}
                                    </div>
                                    {activeHeroSlide.bgIcon}
                                </div>

                                {/* Slider Controls */}
                                {heroSlides.length > 1 && (
                                    <div className="flex items-center justify-between pt-2 border-t border-white/5 relative z-10">
                                        <div className="flex items-center gap-1.5">
                                            {heroSlides.map((slide, idx) => (
                                                <button
                                                    key={slide.id}
                                                    type="button"
                                                    onClick={() => setHeroSlideIdx(idx)}
                                                    aria-label={`Go to slide ${idx + 1}`}
                                                    className={`h-1.5 rounded-full transition-all cursor-pointer ${
                                                        idx === heroSlideIdx % heroSlides.length
                                                            ? 'w-6 bg-brand-primary'
                                                            : 'w-1.5 bg-white/20 hover:bg-white/40'
                                                    }`}
                                                />
                                            ))}
                                        </div>
                                        <div className="flex items-center gap-1">
                                            <button
                                                type="button"
                                                onClick={() => setHeroSlideIdx((prev) => (prev - 1 + heroSlides.length) % heroSlides.length)}
                                                aria-label="Previous slide"
                                                className="p-1.5 rounded-lg text-text-secondary hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                                            >
                                                <ChevronLeft className="w-4 h-4" />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setHeroSlideIdx((prev) => (prev + 1) % heroSlides.length)}
                                                aria-label="Next slide"
                                                className="p-1.5 rounded-lg text-text-secondary hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                                            >
                                                <ChevronRight className="w-4 h-4" />
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </Card>

                        {/* Metrics Grid */}
                        <section aria-labelledby="metrics-heading" className="grid grid-cols-2 md:grid-cols-3 gap-4">
                            <h2 id="metrics-heading" className="sr-only">Performance Metrics</h2>
                            
                            {/* XP Progress Card */}
                            <Card variant="default" className="p-5 flex flex-col justify-center gap-3 col-span-2 md:col-span-1">
                                <div className="flex items-center justify-between relative z-10">
                                    <h3 className="text-xs font-bold text-text-secondary uppercase tracking-widest">Rank & XP</h3>
                                    <Badge variant="rank" className="!text-[10px]">{player.rankTitle}</Badge>
                                </div>
                                <div className="relative z-10">
                                    <div className="flex justify-between items-end mb-2">
                                        <div className="flex items-baseline gap-1">
                                            <span className="text-brand-primary font-black text-xl leading-none">{player.xpWithinLevel}</span>
                                            <span className="text-text-secondary font-bold text-xs">{player.nextLevelXp > 0 ? `/ ${player.nextLevelXp}` : ""}</span>
                                        </div>
                                    </div>
                                    <div className="w-full h-3 bg-bg-surface-elevated rounded-full overflow-hidden border border-border-subtle shadow-inner">
                                        <div
                                            className="h-full bg-gradient-to-r from-brand-primary to-orange-500 rounded-full shadow-sm"
                                            style={{
                                                width: `${Number.isNaN(animatedProgress) ? 0 : animatedProgress}%`,
                                                transition: shouldReduceMotion ? 'none' : 'width 1.2s ease-out',
                                                opacity: animatedProgress > 0 ? 1 : 0
                                            }}
                                        ></div>
                                    </div>
                                </div>
                            </Card>

                            {/* Accuracy/Mastery Card */}
                            <Card variant="default" className="p-5 flex flex-col justify-center gap-3 relative overflow-hidden">
                                <Zap className="absolute -right-4 -bottom-4 w-24 h-24 text-semantic-info opacity-5 pointer-events-none" />
                                <div className="flex items-center justify-between relative z-10">
                                    <h3 className="text-xs font-bold text-text-secondary uppercase tracking-widest">Mastery</h3>
                                    <div className="w-6 h-6 rounded-full bg-semantic-info/10 flex items-center justify-center border border-semantic-info/20">
                                        <Zap className="w-3 h-3 text-semantic-info" />
                                    </div>
                                </div>
                                <div className="flex items-baseline gap-1 relative z-10">
                                    <span className="text-white font-black text-3xl leading-none">{averageMastery}</span>
                                    <span className="text-text-secondary font-bold text-sm">%</span>
                                </div>
                            </Card>

                            {/* Streak Card */}
                            <Card variant="default" className="p-5 flex flex-col justify-center gap-3 relative overflow-hidden">
                                <Flame className="absolute -right-4 -bottom-4 w-24 h-24 text-orange-500 opacity-5 pointer-events-none" />
                                <div className="flex items-center justify-between relative z-10">
                                    <h3 className="text-xs font-bold text-text-secondary uppercase tracking-widest">Streak</h3>
                                    <div className={`w-6 h-6 rounded-full flex items-center justify-center border ${player.streak > 0 ? 'bg-orange-500/10 border-orange-500/20' : 'bg-bg-surface-elevated border-border-subtle'}`}>
                                        <Flame className={`w-3 h-3 ${player.streak > 0 ? 'text-orange-500' : 'text-text-muted'}`} />
                                    </div>
                                </div>
                                <div className="relative z-10">
                                    <div className="flex items-baseline gap-1 mb-1">
                                        <span className="text-white font-black text-3xl leading-none">{player.streak}</span>
                                        <span className="text-text-secondary font-bold text-sm">Days</span>
                                    </div>
                                    {player.streak === 0 && (
                                        <p className="text-[10px] text-text-muted font-bold tracking-wide">Start your streak today!</p>
                                    )}
                                </div>
                            </Card>
                        </section>
                    </div>
                )}

                {/* Dynamic Notice Board (Bottom) */}
                {currentNotice && (
                    <div 
                        className="mt-4"
                        onMouseEnter={() => setIsNoticePaused(true)}
                        onMouseLeave={() => setIsNoticePaused(false)}
                    >
                        <DynamicNoticeBoard 
                            icon={currentNotice.icon}
                            message={currentNotice.message}
                            buttonText={currentNotice.action_cta}
                            onClickAction={currentNotice.action_url ? () => onNavigate(currentNotice.action_url!) : undefined}
                            onDismiss={() => handleDismissNotice(currentNotice)}
                        />
                    </div>
                )}

                {/* Arsenal */}
                <Card variant="default" className="mb-10">
                    <div className="mb-6">
                        <h3 className="text-2xl font-black text-text-primary tracking-tight flex items-center gap-2 mb-1">
                            <Swords className="w-6 h-6 text-brand-primary fill-brand-primary"/> My Arsenal
                        </h3>
                        <p className="text-sm text-text-secondary font-bold">{curriculum?.name ? `Subjects for ${curriculum.name}` : 'Your subjects'}</p>
                    </div>

                    <div className="grid grid-cols-1 gap-4 relative z-10">
                        {isLoading ? (
                            Array.from({ length: 3 }).map((_, i) => (
                                <MidnightSkeleton key={i} className="w-full h-36 rounded-[2rem]" />
                            ))
                        ) : fetchError ? (
                            <div role="alert" className="col-span-1 text-center text-semantic-error py-8">{fetchError}</div>
                        ) : subjects.length > 0 ? (
                            subjects.map((sub) => (
                                <LearningCard
                                    key={sub.id}
                                    lockedReason={sub.has_questions === false ? NO_QUESTIONS : undefined}
                                    onOpen={() => onNavigate('chapterview', sub.id)}
                                    heading={
                                        <div className="min-w-0 flex-1 overflow-hidden">
                                            <div className="flex items-center gap-3 min-w-0">
                                                <div className="shrink-0 w-9 h-9 rounded-xl font-black flex items-center justify-center text-sm border shadow-inner bg-brand-primary/10 text-brand-primary border-brand-primary/30">
                                                    {getIcon(sub.icon || '', "w-4 h-4")}
                                                </div>
                                                <div className="min-w-0 flex-1">
                                                    <div className="flex items-center gap-2.5 min-w-0">
                                                        <h4 className="font-black text-lg text-text-primary group-hover/learning:text-brand-primary transition-colors leading-tight truncate">
                                                            {sub.name}
                                                        </h4>
                                                        {sub.total_xp !== undefined && (
                                                            <span className="shrink-0 text-[11px] font-black text-brand-primary bg-brand-primary/10 border border-brand-primary/20 px-2 py-0.5 rounded-full">
                                                                {sub.total_xp} XP
                                                            </span>
                                                        )}
                                                    </div>
                                                    {sub.curriculum_medium?.toLowerCase() !== 'english' && (
                                                        <span className="text-xs font-bold text-text-secondary block truncate mt-0.5">
                                                            {sub.name_translations?.[sub.curriculum_medium?.toLowerCase() === 'hindi' ? 'hi' : sub.curriculum_medium?.toLowerCase().substring(0, 2) || 'hi'] || sub.name_translations?.hi}
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    }
                                >
                                    <StatStrip
                                        accuracy={sub.accuracy}
                                        practices={sub.learning_analytics?.completed_topic_practices ?? 0}
                                        proficiency={sub.learning_analytics?.proficiency}
                                    />
                                </LearningCard>
                            ))
                        ) : (
                            <div className="col-span-1 flex flex-col items-center justify-center text-center text-text-secondary py-12 px-6 md:px-10 bg-bg-surface rounded-[2rem] border-2 border-border-subtle/50 border-dashed">
                                <BookOpen className="w-12 h-12 text-border-subtle mb-4" />
                                <h4 className="text-xl font-black text-text-primary tracking-tight mb-2">Coming Soon!</h4>
                                <p className="font-bold text-sm max-w-sm">We are preparing the curriculum. Check back later to start your journey.</p>
                            </div>
                        )}
                    </div>
                </Card>

            </div>

            <style>{`
            .custom-animate-float { animation: float 3s ease-in-out infinite; }
            @keyframes float {
                0%, 100% { transform: translateY(0); }
                50% { transform: translateY(-5px); }
            }
            .animate-shadow-pulse { animation: shadow-pulse 3s infinite ease-in-out; }
            @keyframes shadow-pulse {
                0%, 100% { filter: drop-shadow(0 0 10px rgba(251,192,45,0.4)); }
                50% { filter: drop-shadow(0 0 25px rgba(251,192,45,0.8)); }
            }
            .scrollbar-hide::-webkit-scrollbar {
                display: none;
            }
            .scrollbar-hide {
                -ms-overflow-style: none;
                scrollbar-width: none;
            }
            `}</style>
        </div>
    );
}
