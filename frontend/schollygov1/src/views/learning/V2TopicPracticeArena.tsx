import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { AlertCircle, Check, ClipboardList, Home, Loader2, Play, RotateCcw, TriangleAlert, X } from 'lucide-react';
import { AcademicContent } from '../../components/ui/AcademicContent';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { useAuthStore } from '../../stores/auth';

type Option = { id: string; text: string | null; image_url: string | null; image_alt?: string | null };
type Question = {
    issued_question_id: number;
    question_id?: number;
    sequence_order: number;
    question_text: string;
    question_image_alt?: string | null;
    content_format_version?: string;
    question_image_url: string | null;
    question_type: 'mcq' | 'msq' | 'true_false';
    options: Option[];
};
type Feedback = {
    is_correct: boolean | null;
    correct_answers?: Array<string | number | { id?: string; text?: string }>;
    correct_option_ids?: string[];
    explanation?: string | null;
};
type AnswerResponse = {
    status: 'active' | 'expired';
    ready_to_complete?: boolean;
    next_question?: Question | null;
    feedback?: Feedback;
};
type CompleteResponse = {
    status: 'completed';
    score: number;
    total_questions: number;
    earned_xp: number;
    reward: { total_xp?: number; current_streak?: number; rank_title?: string; cap_limited_reason?: string | null };
    results: Array<{
        issued_question_id: number;
        is_correct: boolean | null;
        correct_answers: Array<string | number>;
        explanation: string | null;
    }>;
};
type Phase = 'starting' | 'question' | 'feedback' | 'completing' | 'result' | 'review' | 'error';
type ReviewedAnswer = CompleteResponse['results'][number] & {
    question: Question | null;
    response_status: 'answered' | 'skipped' | 'unanswered';
    selected_option_ids: string[];
};

function Stem({ question }: { question: Question }) {
    return <AcademicContent source={question.question_text} format={question.content_format_version}
        imageUrl={question.question_image_url} imageAlt={question.question_image_alt} />;
}

function OptionContent({ question, option }: { question: Question; option: Option }) {
    return <AcademicContent variant="option" source={option.text ?? ''}
        format={question.content_format_version} imageUrl={option.image_url} imageAlt={option.image_alt} />;
}

function ReviewCard({ item }: { item: ReviewedAnswer }) {
    const { question, response_status, is_correct } = item;
    const outcome = response_status === 'skipped' ? 'Skipped' : response_status === 'unanswered'
        ? 'Unanswered' : is_correct == null ? 'Result unavailable' : is_correct ? 'Correct' : 'Incorrect';
    const heading = useRef<HTMLHeadingElement>(null);
    useEffect(() => {
        heading.current?.focus({ preventScroll: true });
        heading.current?.scrollIntoView({ block: 'start' });
    }, [item]);
    const ids = new Set(question?.options.map(option => option.id));
    const knownKey = item.correct_answers.length > 0 &&
        item.correct_answers.every(id => typeof id === 'string' && ids.has(id));
    return <article className="min-w-0 space-y-5">
        <h2 ref={heading} tabIndex={-1} className="scroll-mt-40 text-xl font-black">
            {outcome}{question && <span className="ml-3 text-sm text-text-secondary">
                {{ mcq: 'Single choice', msq: 'Multiple select', true_false: 'True or False' }[question.question_type]}
            </span>}
        </h2>
        {question ? <>
            <Stem question={question} />
            {!knownKey && <p>Correct options unavailable for this snapshot.</p>}
            <ol aria-label="Reviewed options" className="space-y-3">
                {question.options.map((option, index) => {
                    const chosen = item.selected_option_ids.includes(option.id);
                    const correct = knownKey && item.correct_answers.includes(option.id);
                    const label = correct ? (chosen ? 'Selected and correct' : 'Correct answer')
                        : chosen ? (knownKey ? 'Selected and incorrect' : 'Selected') : 'Not selected';
                    const style = correct ? 'border-semantic-success bg-semantic-success/10' :
                        chosen && knownKey ? 'border-semantic-error bg-semantic-error/10' : 'border-border-subtle bg-bg-surface';
                    return <li key={option.id} className={'flex items-start gap-2.5 sm:gap-3 rounded-2xl border-2 p-3 sm:p-4 ' + style}>
                        <span className="mt-0.5 shrink-0 font-black">{String.fromCharCode(65 + index)}</span>
                        <div className="min-w-0 flex-1">
                            <OptionContent question={question} option={option} />
                            <span className="mt-2 flex items-center gap-1 text-xs font-bold">
                                {correct ? <Check aria-hidden size={16} /> : chosen && knownKey ? <X aria-hidden size={16} /> : null}
                                {label}
                            </span>
                        </div>
                    </li>;
                })}
            </ol>
            <section className="min-w-0 space-y-3 rounded-2xl border border-border-subtle bg-bg-surface p-4">
                <h3 className="font-black">Explanation</h3>
                {item.explanation ? <AcademicContent variant="explanation" source={item.explanation}
                    format={question.content_format_version} /> : <p>No explanation recorded.</p>}
            </section>
        </> : <p>The original question is unavailable.</p>}
    </article>;
}


function errorMessage(data: any, status: number): string {
    const detail = data?.detail;
    if (typeof detail === 'string') return detail;
    if (typeof detail?.message === 'string') return detail.message;
    if (typeof data?.message === 'string') return data.message;
    return `Quiz request failed (${status}).`;
}

function QuizActionBar({ children, review = false }: { children: React.ReactNode; review?: boolean }) {
    return <footer aria-label="Quiz actions" className="shrink-0 border-t border-white/10 bg-bg-app px-3 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] sm:px-6 md:pl-20 lg:px-8 lg:pl-24">
        <div className={review ? 'mx-auto grid max-w-2xl grid-cols-2 gap-3' : 'mx-auto max-w-[860px] flex justify-end'}>
            {children}
        </div>
    </footer>;
}

export default function V2TopicPracticeArena({ topic, chapter, apiBase, onBack, onQuizComplete }: {
    topic?: any;
    chapter?: any;
    apiBase: string;
    onBack: () => void;
    onQuizComplete: (result: any) => void;
}) {
    const topicCode = String(topic?.code || topic?.id || '');
    const chapterCode = String(chapter?.code || chapter?.id || '');
    const isChapterQuiz = !topic && !!chapter;
    const scopeCode = isChapterQuiz ? chapterCode : topicCode;
    const startPath = isChapterQuiz
        ? `/chapters/${encodeURIComponent(chapterCode)}/quiz-sessions`
        : `/practice/topics/${encodeURIComponent(topicCode)}/sessions`;
    const sessionId = useRef<string | null>(null);
    const completed = useRef(false);
    const questionStartedAt = useRef(Date.now());
    const [submitting, setSubmitting] = useState(false);
    const busy = useRef(false);
    const pendingAnswer = useRef<{ questionId: number; selected_option_ids: string[]; hinted: boolean; time_spent_seconds: number } | null>(null);
    const [retry, setRetry] = useState(0);
    const [countdown, setCountdown] = useState(3);
    const [introReady, setIntroReady] = useState(isChapterQuiz);
    const [phase, setPhase] = useState<Phase>('starting');
    const [error, setError] = useState<string | null>(null);
    const [question, setQuestion] = useState<Question | null>(null);
    const [upcoming, setUpcoming] = useState<Question | null>(null);
    const [selected, setSelected] = useState<string[]>([]);
    const [feedback, setFeedback] = useState<Feedback | null>(null);
    const [readyToComplete, setReadyToComplete] = useState(false);
    const [totalQuestions, setTotalQuestions] = useState(10);
    const [result, setResult] = useState<CompleteResponse | null>(null);
    const [reviewedAnswers, setReviewedAnswers] = useState<ReviewedAnswer[]>([]);
    const [reviewLoading, setReviewLoading] = useState(false);
    const [reviewError, setReviewError] = useState(false);
    const [reviewIndex, setReviewIndex] = useState(0);
    const [reportOpen, setReportOpen] = useState(false);
    const [reportIssue, setReportIssue] = useState('unclear');
    const [reportComment, setReportComment] = useState('');
    const [reportStatus, setReportStatus] = useState<string | null>(null);
    const [reportSending, setReportSending] = useState(false);
    const [discardOpen, setDiscardOpen] = useState(false);
    const [discardBusy, setDiscardBusy] = useState(false);
    const [discardError, setDiscardError] = useState<string | null>(null);

    useEffect(() => {
        if (introReady || isChapterQuiz) return;
        const timer = window.setTimeout(() => {
            if (countdown <= 1) {
                setCountdown(0);
                setIntroReady(true);
            } else {
                setCountdown(value => value - 1);
            }
        }, 1000);
        return () => window.clearTimeout(timer);
    }, [countdown, introReady, isChapterQuiz]);

    const correctOptionIds = (currentQuestion: Question, answerFeedback: Feedback | null): Set<string> => {
        const ids = new Set(answerFeedback?.correct_answers ?? []);
        return new Set(currentQuestion.options.filter(option => ids.has(option.id)).map(option => option.id));
    };

    const { authenticatedFetch } = useAuthStore();
    const request = async (path: string, body?: unknown, signal?: AbortSignal) => {
        const response = await authenticatedFetch(`${apiBase.replace(/\/$/, '')}${path}`, {
            method: 'POST',
            headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
            ...(body === undefined ? {} : { body: JSON.stringify(body) }),
            signal
        });
        const data = await response.json().catch(() => null);
        if (!response.ok) throw new Error(errorMessage(data, response.status));
        return data;
    };

    useEffect(() => {
        if (!introReady) return;
        let cancelled = false;
        const controller = new AbortController();
        completed.current = false;
        sessionId.current = null;
        pendingAnswer.current = null;
        setPhase('starting');
        setError(null);
        setQuestion(null);
        setResult(null);
        setReviewError(false);
        setReviewedAnswers([]);
        setReviewIndex(0);
        if (!scopeCode) {
            setError(isChapterQuiz ? 'This chapter has no code.' : 'This topic has no code.');
            setPhase('error');
            return;
        }
        void request(startPath, undefined, controller.signal)
            .then(data => {
                if (!data || typeof data.session_id !== 'string' || !data.question
                    || typeof data.question.issued_question_id !== 'number' || !Array.isArray(data.question.options)) {
                    throw new Error('The quiz session response is incomplete.');
                }
                if (cancelled) return;
                sessionId.current = data.session_id;
                setTotalQuestions(Number(data.total_questions) || 10);
                setQuestion(data.question);
                setSelected([]);
                questionStartedAt.current = Date.now();
                setPhase('question');
            })
            .catch(cause => {
                if (cancelled || controller.signal.aborted) return;
                setError(cause instanceof Error ? cause.message : 'Unable to start practice.');
                setPhase('error');
            });
        return () => {
            cancelled = true;
            controller.abort();
            if (sessionId.current && !completed.current) {
                void request(`/quiz-sessions/${sessionId.current}/discard`).catch(() => undefined);
            }
        };
    }, [scopeCode, startPath, apiBase, retry, introReady]);

    const submitReport = async () => {
        if (!question?.question_id || reportSending) return;
        setReportSending(true);
        setReportStatus(null);
        try {
            await request(`/questions/${question.question_id}/reports`, {
                issue_type: reportIssue,
                comment: reportComment.trim() || null
            });
            setReportOpen(false);
            setReportComment('');
            setReportStatus('Report sent. Thank you for helping improve this question.');
        } catch (cause) {
            setReportStatus(cause instanceof Error ? cause.message : 'Could not send report.');
        } finally {
            setReportSending(false);
        }
    };

    const submitAnswer = async (choice: string[]) => {
        if (!sessionId.current || !question || busy.current) return;
        busy.current = true;
        setSubmitting(true);
        setError(null);
        try {
            const seconds = Math.min(3600, Math.max(0, Math.round((Date.now() - questionStartedAt.current) / 1000)));
            const payload = pendingAnswer.current?.questionId === question.issued_question_id
                ? pendingAnswer.current
                : { questionId: question.issued_question_id, selected_option_ids: choice, hinted: false, time_spent_seconds: seconds };
            pendingAnswer.current = payload;
            const data: AnswerResponse = await request(
                `/practice/sessions/${sessionId.current}/answers/${question.issued_question_id}`,
                { selected_option_ids: payload.selected_option_ids, hinted: payload.hinted, time_spent_seconds: payload.time_spent_seconds }
            );
            if (data.status === 'expired') throw new Error('This quiz session expired. Start a new round.');
            if (data.status !== 'active' || typeof data.ready_to_complete !== 'boolean') {
                throw new Error('The answer response is incomplete.');
            }
            setSelected(choice);
            setFeedback(isChapterQuiz ? null : data.feedback || null);
            setUpcoming(data.next_question || null);
            setReadyToComplete(data.ready_to_complete);
            setPhase('feedback');
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : 'Unable to submit answer.');
        } finally {
            busy.current = false;
            setSubmitting(false);
        }
    };

    const complete = async () => {
        if (!sessionId.current || busy.current) return;
        busy.current = true;
        setError(null);
        setPhase('completing');
        try {
            const data: CompleteResponse = await request(`/quiz-sessions/${sessionId.current}/complete`, {});
            if (data.status !== 'completed' || typeof data.earned_xp !== 'number') {
                throw new Error('The completion response is incomplete.');
            }
            completed.current = true;
            setResult(data);
            setPhase('result');
            onQuizComplete({ ...data, accuracy: data.total_questions ? Math.round(100 * data.score / data.total_questions) : 0 });
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : 'Unable to complete the quiz.');
            setPhase('feedback');
        } finally {
            busy.current = false;
        }
    };

    const topRef = useRef<HTMLDivElement>(null);
    const feedbackRef = useRef<HTMLDivElement>(null);
    const [advanceLocked, setAdvanceLocked] = useState(false);
    const active = phase === 'question' || phase === 'feedback' || phase === 'review';

    useLayoutEffect(() => {
        const panel = topRef.current;
        if (!panel) return;
        const main = panel.closest('main');
        if (main) main.scrollTop = 0;
        if (phase === 'feedback') {
            const notice = feedbackRef.current;
            if (notice) {
                notice.focus({ preventScroll: true });
                const top = notice.getBoundingClientRect().top - panel.getBoundingClientRect().top;
                if (top < 0 || top + notice.offsetHeight > panel.clientHeight) panel.scrollTop += top - 12;
            }
            setAdvanceLocked(true);
            const timer = window.setTimeout(() => setAdvanceLocked(false), 450);
            return () => window.clearTimeout(timer);
        }
        panel.scrollTop = 0;
        if (phase === 'question') panel.focus({ preventScroll: true });
    }, [phase, question?.issued_question_id, reviewIndex, introReady]);

    const continueRound = () => {
        if (readyToComplete) {
            void complete();
        } else if (upcoming) {
            pendingAnswer.current = null;
            setQuestion(upcoming);
            setUpcoming(null);
            setSelected([]);
            setFeedback(null);
            questionStartedAt.current = Date.now();
            setPhase('question');
            setReportStatus(null);
        } else {
            setError('The next question is unavailable.');
        }
    };

    const openReview = async () => {
        const id = sessionId.current;
        if (!completed.current || !id || reviewLoading || !result) return;
        setReviewIndex(0);
        if (reviewedAnswers.length) {
            setPhase('review');
            return;
        }
        setReviewLoading(true);
        setReviewError(false);
        try {
            const response = await authenticatedFetch(
                apiBase.replace(/\/$/, '') + '/quiz-sessions/' + encodeURIComponent(id) + '/review',
                { method: 'GET', cache: 'no-store' }
            );
            if (!response.ok) throw new Error('Review unavailable');
            const items: ReviewedAnswer[] = await response.json();
            if (!Array.isArray(items) || !items.length) throw new Error('Missing snapshots');
            if (sessionId.current !== id || !completed.current) return;
            setReviewedAnswers(items);
            setPhase('review');
        } catch {
            setReviewError(true);
        } finally {
            setReviewLoading(false);
        }
    };

    const playAgain = () => {
        setReviewIndex(0);
        setError(null);
        if (isChapterQuiz) {
            setRetry(value => value + 1);
        } else {
            setCountdown(3);
            setIntroReady(false);
        }
    };

    const requestLeave = () => {
        if (busy.current) return;
        if (!sessionId.current || completed.current) {
            onBack();
            return;
        }
        setDiscardError(null);
        setDiscardOpen(true);
    };

    const discardQuiz = async () => {
        if (busy.current || discardBusy) return;
        const id = sessionId.current;
        if (!id) {
            onBack();
            return;
        }
        setDiscardBusy(true);
        setDiscardError(null);
        try {
            const response = await request(`/quiz-sessions/${id}/discard`);
            if (response?.status !== 'discarded') throw new Error('The quiz could not be discarded. Please try again.');
            sessionId.current = null;
            setDiscardOpen(false);
            onBack();
        } catch (cause) {
            setDiscardError(cause instanceof Error ? cause.message : 'Could not discard the quiz. Please try again.');
        } finally {
            setDiscardBusy(false);
        }
    };

    if (!isChapterQuiz && !introReady) {
        return <div className="min-h-full bg-bg-app text-white flex items-center justify-center px-4 py-8 sm:py-12 md:pl-20">
            <div className="relative w-full max-w-md rounded-3xl sm:rounded-[2.5rem] border border-brand-primary/30 bg-bg-surface px-5 py-7 sm:px-8 sm:py-9 shadow-[0_20px_70px_rgba(0,0,0,0.35)]">
                <button type="button" onClick={requestLeave} aria-label="Leave quiz"
                    className="absolute right-4 top-4 sm:right-5 sm:top-5 rounded-lg p-1.5 text-text-secondary hover:bg-white/10 hover:text-white"><X className="h-5 w-5" /></button>
                <div className="mx-auto mb-6 sm:mb-7 flex h-16 w-16 sm:h-20 sm:w-20 items-center justify-center rounded-full border border-brand-primary/10 bg-slate-950 text-brand-primary shadow-[0_0_24px_rgba(250,204,21,0.12)]">
                    <Play className="h-7 w-7 sm:h-9 sm:w-9 fill-none" strokeWidth={2.5} />
                </div>
                <div className="text-center">
                    <h1 className="text-2xl sm:text-3xl font-black text-white break-words">{topic?.title || 'Topic Practice'}</h1>
                    <span className="mt-5 sm:mt-6 inline-block rounded-full border border-white/20 px-4 py-1 text-xs font-black uppercase tracking-wide text-white">Practice Mode</span>
                    <p className="mt-4 text-sm font-bold leading-relaxed text-text-secondary">Practise and earn XP<br />Immediate feedback</p>
                </div>
                <div className="mt-7 sm:mt-8 flex min-h-12 sm:min-h-14 w-full items-center justify-center rounded-2xl bg-brand-primary/60 px-4 text-xs sm:text-sm font-black uppercase tracking-widest text-black" aria-live="polite">
                    Starting in {countdown}...
                </div>
            </div>
        </div>;
    }

    return <div className={active ? 'quiz-active flex h-[calc(100dvh-var(--quiz-header,0px))] flex-col bg-bg-app text-white' : 'min-h-full bg-bg-app text-white'}>
        <div ref={topRef} tabIndex={-1} aria-label="Quiz content"
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pt-4 pb-5 outline-none sm:px-6 md:pl-20 md:pt-8 lg:px-8 lg:pl-24 [@media(max-height:500px)]:pt-1">
        <div className="mx-auto w-full max-w-[860px] min-w-0">
            {(phase === 'question' || phase === 'feedback') && question ? <>
                <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-4 text-[11px] sm:text-xs font-black uppercase tracking-widest text-blue-300">
                    <span className="whitespace-nowrap">Question {question.sequence_order} / {totalQuestions}</span>
                    <div className="flex items-center gap-3 sm:gap-4">
                        <button type="button" disabled={submitting || !question.question_id} onClick={() => { setReportStatus(null); setReportOpen(true); }}
                            className="flex min-h-11 items-center gap-1.5 text-blue-300 hover:text-brand-primary disabled:cursor-not-allowed disabled:opacity-40">
                            <TriangleAlert className="h-4 w-4 shrink-0" /> <span>Report</span>
                        </button>
                        <button type="button" onClick={requestLeave} disabled={submitting} aria-label="Leave quiz"
                            className="flex h-11 w-11 items-center justify-center rounded-lg text-text-secondary hover:bg-white/10 hover:text-white disabled:opacity-40">
                            <X className="h-5 w-5" />
                        </button>
                    </div>
                </div>
                <div className="mt-2.5 sm:mt-4 h-1.5 overflow-hidden rounded-full bg-white/10" role="progressbar"
                    aria-valuenow={question.sequence_order - 1} aria-valuemin={0} aria-valuemax={totalQuestions}>
                    <div className="h-full rounded-full bg-brand-primary transition-all duration-500"
                        style={{ width: `${100 * (question.sequence_order - 1) / totalQuestions}%` }} />
                </div>
                <section aria-label="Question" className="mt-5 sm:mt-8 min-w-0 [@media(max-height:500px)]:mt-2">
                    <Stem question={question} />
                </section>
                <p className="mt-2 text-xs sm:text-sm font-black uppercase tracking-wide text-brand-primary">
                    {question.question_type === 'msq' ? 'Select all that apply' : 'Select one answer'}
                </p>
                <div role="group" aria-label="Answer options" className="mt-5 sm:mt-7 space-y-3 sm:space-y-4 [@media(max-height:500px)]:mt-2 [@media(max-height:500px)]:space-y-2">
                    {question.options.map((option, index) => {
                        const isSelected = selected.includes(option.id);
                        const isCorrect = phase === 'feedback' && correctOptionIds(question, feedback).has(option.id);
                        const isWrongSelection = phase === 'feedback' && feedback?.is_correct === false && isSelected && !isCorrect;
                        return <button key={option.id} type="button" disabled={phase === 'feedback' || submitting}
                            aria-pressed={isSelected}
                            onClick={() => setSelected(current => question.question_type === 'msq'
                                ? current.includes(option.id) ? current.filter(id => id !== option.id) : [...current, option.id]
                                : [option.id])}
                            className={`focus-visible:outline-2 focus-visible:outline-brand-primary flex min-h-[56px] sm:min-h-[68px] [@media(max-height:500px)]:min-h-12 [@media(max-height:500px)]:py-2 w-full items-start gap-2.5 sm:gap-4 rounded-2xl sm:rounded-3xl border-2 px-3.5 py-3 sm:px-5 sm:py-4 text-left text-sm sm:text-base lg:text-lg font-bold transition-colors ${
                                isCorrect ? 'border-semantic-success bg-semantic-success/10' :
                                isWrongSelection ? 'border-semantic-error bg-semantic-error/10' :
                                isSelected ? 'border-brand-primary bg-brand-primary/10' :
                                'border-border-subtle bg-bg-surface hover:border-brand-primary/40'
                            }`}>
                            <span aria-hidden="true" className={`mt-0.5 sm:mt-1 flex h-5 w-5 sm:h-6 sm:w-6 shrink-0 items-center justify-center border-2 ${question.question_type === 'msq' ? 'rounded-md' : 'rounded-full'} ${
                                isCorrect ? 'border-semantic-success text-semantic-success' :
                                isWrongSelection ? 'border-semantic-error text-semantic-error' :
                                isSelected ? 'border-brand-primary text-brand-primary' : 'border-slate-500'
                            }`}>
                                {isCorrect ? <Check className="h-3.5 w-3.5 sm:h-4 sm:w-4" strokeWidth={3} /> :
                                    isWrongSelection ? <X className="h-3.5 w-3.5 sm:h-4 sm:w-4" strokeWidth={3} /> :
                                    isSelected ? <Check className="h-3.5 w-3.5 sm:h-4 sm:w-4" strokeWidth={3} /> : null}
                            </span>
                            <span className="mt-0.5 shrink-0 font-black text-text-primary">{String.fromCharCode(65 + index)}</span>
                            <div className="min-w-0 flex-1">
                                <OptionContent option={option} question={question} />
                            </div>
                            {isCorrect && <span className="sr-only">Correct answer</span>}
                            {isWrongSelection && <span className="sr-only">Incorrect selection</span>}
                        </button>;
                    })}
                </div>
                {phase === 'feedback' && <div ref={feedbackRef} tabIndex={-1} className="outline-none">
                {feedback && <div className="mt-5 sm:mt-6 rounded-2xl border-2 border-brand-primary/40 bg-bg-surface p-4 sm:p-6">
                    {feedback.explanation ? <>
                        <p className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-brand-primary">
                            <AlertCircle className="h-4 w-4 shrink-0" /> {feedback.is_correct == null ? 'Explanation' : feedback.is_correct ? 'Correct - Explanation' : 'Not quite - Explanation'}
                        </p>
                        <div className="mt-2.5 sm:mt-3 min-w-0" role="status">
                            <AcademicContent variant="explanation" source={feedback.explanation}
                                format={question.content_format_version} />
                        </div>
                    </> : <p className="font-bold">{feedback.is_correct ? 'Correct' : 'Not quite'}</p>}
                </div>}
                {phase === 'feedback' && isChapterQuiz && !feedback &&
                    <p className="mt-5 sm:mt-6 rounded-2xl bg-bg-surface p-4 sm:p-5 text-sm sm:text-base text-text-secondary">Answer saved. Results appear when the Chapter Quiz is complete.</p>}
                </div>}
                {error && <p role="alert" className="mt-4 text-sm text-semantic-error">{error}</p>}
                {reportStatus && !reportOpen && <p role="status" className="mt-4 text-sm text-text-secondary">{reportStatus}</p>}
            </> : phase === 'result' && result ? <div className="mx-auto flex min-h-[60vh] sm:min-h-[75vh] max-w-2xl flex-col items-center justify-center py-8 sm:py-12 text-center">
                <h1 className="max-w-2xl text-2xl sm:text-4xl lg:text-5xl font-black leading-tight tracking-tight text-text-primary">
                    {result.score / result.total_questions >= 0.8 ? 'Excellent Work!' : 'Keep Going! Practice Makes Perfect.'}
                </h1>
                <p className="mt-3 text-xs font-black uppercase tracking-widest text-text-secondary">{isChapterQuiz ? chapter?.title || 'Chapter Quiz' : topic?.title || 'Topic Practice'}</p>
                <div className="mt-6 sm:mt-8 w-full max-w-md rounded-3xl sm:rounded-[2rem] border border-border-subtle bg-bg-surface px-4 py-6 sm:px-6 sm:py-7 shadow-xl">
                    <h2 className="text-xl font-black text-text-primary">{isChapterQuiz ? 'Chapter Quiz Result' : 'Practice Result'}</h2>
                    <p className="mt-5 text-xs font-black uppercase tracking-wider text-text-secondary">Accuracy: {result.score} / {result.total_questions} correct</p>
                    <div className="mt-4 h-4 overflow-hidden rounded-full bg-border-subtle" role="progressbar" aria-valuenow={result.score}
                        aria-valuemin={0} aria-valuemax={result.total_questions} aria-label="Quiz score">
                        <div className="h-full bg-brand-primary" style={{ width: `${100 * result.score / result.total_questions}%` }} />
                    </div>
                    <p className="mt-4 text-sm font-black text-text-primary">{Math.round(100 * result.score / result.total_questions)}% correct this round</p>
                    <p className="mt-3 text-sm text-text-secondary">{result.score === result.total_questions
                        ? 'Great work! You answered every question correctly.'
                        : 'Review your answers and keep practising.'}</p>
                    <p className="mt-3 text-sm font-bold text-text-primary">{result.earned_xp} XP earned</p>
                    {result.reward?.cap_limited_reason && (
                        <p className="mt-2 text-xs text-text-secondary">XP was limited by today’s reward policy.</p>
                    )}
                </div>
                <div className="mt-8 flex w-full max-w-md flex-col gap-3">
                    <button type="button" disabled={reviewLoading} onClick={playAgain}
                        className="flex min-h-14 w-full items-center justify-center gap-2 rounded-xl bg-brand-primary px-5 text-sm font-black uppercase tracking-widest text-black hover:bg-yellow-300">
                        <RotateCcw className="h-5 w-5" /> Play Again
                    </button>
                    {reviewError && <p role="alert">Unable to load answers. Try Review Answers again.</p>}
                    <button type="button" onClick={openReview} disabled={reviewLoading}
                        className="flex min-h-14 w-full items-center justify-center gap-2 rounded-xl border border-border-subtle px-5 text-sm font-black uppercase tracking-widest text-text-secondary hover:border-brand-primary/40 disabled:opacity-40">
                        <ClipboardList className="h-5 w-5" /> {reviewLoading ? 'Loading review...' : 'Review Answers'}
                    </button>
                    <button type="button" onClick={requestLeave}
                        className="flex min-h-14 w-full items-center justify-center gap-2 text-sm font-black uppercase tracking-widest text-text-secondary hover:text-text-primary">
                        <Home className="h-5 w-5" /> Back to Chapter
                    </button>
                </div>
            </div> : phase === 'review' && result ? <div className="mx-auto min-w-0 max-w-2xl py-8 text-text-primary">
                <div className="flex items-center justify-between gap-4">
                    <h1 className="text-2xl font-black">Review Answers</h1>
                    <button type="button" onClick={() => setPhase('result')} aria-label="Back to result"
                        className="min-h-11 min-w-11 rounded-lg p-3 text-text-primary hover:bg-bg-surface"><X className="h-5 w-5" /></button>
                </div>
                <div className="mt-6 min-w-0 space-y-4">
                    <p aria-live="polite" className="text-sm font-bold text-text-secondary">
                        Question {reviewedAnswers[reviewIndex].question?.sequence_order ?? reviewIndex + 1} / {result.total_questions}
                    </p>
                    <ReviewCard item={reviewedAnswers[reviewIndex]} />
                </div>
            </div> : <Card className="mx-auto mt-12 max-w-xl space-y-6 p-8">
                <div className="flex items-start justify-between gap-4">
                    <h1 className="text-2xl font-black">{isChapterQuiz ? chapter?.title || 'Chapter Quiz' : topic?.title || 'Topic Practice'}</h1>
                    <button type="button" onClick={requestLeave} disabled={phase === 'completing'} aria-label="Leave quiz"
                        className="rounded-lg p-1 text-text-secondary hover:bg-white/10 hover:text-white disabled:opacity-40"><X className="h-5 w-5" /></button>
                </div>
                {(phase === 'starting' || phase === 'completing') &&
                    <p className="flex items-center gap-2 text-text-secondary"><Loader2 className="h-5 w-5 animate-spin" />
                        {phase === 'starting' ? 'Starting quiz...' : 'Saving your result...'}</p>}
                {phase === 'error' && <div className="space-y-4">
                    <p role="alert" className="flex items-center gap-2 text-semantic-error"><AlertCircle />{error}</p>
                    <Button onClick={() => setRetry(value => value + 1)}>Retry</Button>
                </div>}
            </Card>}
        </div>
        </div>
        {(phase === 'question' || phase === 'feedback') && question && <QuizActionBar>
            <button type="button" disabled={submitting || (phase === 'question' ? !selected.length : advanceLocked)}
                onClick={() => phase === 'question' ? void submitAnswer(selected) : continueRound()}
                className="flex min-h-12 gap-2 md:max-w-sm w-full items-center justify-center rounded-xl bg-brand-primary px-4 sm:px-5 text-xs sm:text-sm font-black uppercase tracking-widest text-black shadow-[0_0_20px_rgba(250,204,21,0.2)] transition-colors hover:bg-yellow-300 disabled:cursor-not-allowed disabled:opacity-50">
                {submitting && <Loader2 aria-hidden className="h-5 w-5 animate-spin" />}
                {submitting ? (isChapterQuiz ? 'Submitting...' : 'Checking...') : phase === 'question' ? (isChapterQuiz ? 'Submit Answer' : 'Check Answer') : readyToComplete ? 'Finish and Save Result' : 'Next Question'}
            </button>
        </QuizActionBar>}
        {phase === 'review' && result && <QuizActionBar review>
            <Button size="sm" className="min-h-12" variant="secondary" onClick={() => setReviewIndex(value => value - 1)}
                disabled={reviewIndex === 0}>Previous</Button>
            <Button size="sm" className="min-h-12" onClick={() => reviewIndex + 1 === reviewedAnswers.length
                ? setPhase('result') : setReviewIndex(value => value + 1)}>
                {reviewIndex + 1 === reviewedAnswers.length ? 'Result' : 'Next'}
            </Button>
        </QuizActionBar>}
        {reportOpen && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-4">
            <div role="dialog" aria-modal="true" aria-label="Report question" className="w-full max-w-md max-h-[90vh] overflow-y-auto space-y-4 rounded-2xl sm:rounded-3xl border border-white/10 bg-bg-surface p-5 sm:p-6 shadow-2xl">
                <h2 className="text-lg sm:text-xl font-black">Report this question</h2>
                <label className="block text-sm font-bold text-text-secondary">Issue
                    <select value={reportIssue} onChange={event => setReportIssue(event.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-bg-app p-3 text-white">
                        <option value="unclear">Unclear question</option>
                        <option value="wrong_answer">Wrong answer</option>
                        <option value="incomplete_question">Incomplete question</option>
                        <option value="other">Other</option>
                    </select>
                </label>
                <label className="block text-sm font-bold text-text-secondary">Details (optional)
                    <textarea value={reportComment} onChange={event => setReportComment(event.target.value)} maxLength={2000} rows={3}
                        className="mt-2 w-full rounded-xl border border-white/10 bg-bg-app p-3 text-white" />
                </label>
                {reportStatus && <p role="alert" className="text-sm text-semantic-error">{reportStatus}</p>}
                <div className="flex flex-col-reverse sm:flex-row gap-2.5 sm:gap-3">
                    <Button onClick={() => void submitReport()} disabled={reportSending} className="w-full sm:w-auto">{reportSending ? 'Sending...' : 'Send report'}</Button>
                    <Button variant="secondary" onClick={() => setReportOpen(false)} disabled={reportSending} className="w-full sm:w-auto">Cancel</Button>
                </div>
            </div>
        </div>}
        {discardOpen && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-4 backdrop-blur-sm">
            <div role="dialog" aria-modal="true" aria-labelledby="discard-title"
                className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl sm:rounded-3xl border border-brand-primary/30 bg-bg-surface p-5 sm:p-8 text-center shadow-2xl">
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-brand-primary/30 bg-brand-primary/10 text-brand-primary">
                    <TriangleAlert className="h-8 w-8" />
                </div>
                <h2 id="discard-title" className="mt-5 text-2xl font-black text-white">Discard this quiz?</h2>
                <p className="mt-3 text-sm leading-relaxed text-text-secondary">Your answers in this unfinished quiz will not be saved.</p>
                {discardError && <p role="alert" className="mt-4 text-sm text-semantic-error">{discardError}</p>}
                <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                    <Button variant="secondary" onClick={() => setDiscardOpen(false)} disabled={discardBusy} className="w-full">Keep practising</Button>
                    <Button variant="destructive" onClick={() => void discardQuiz()} disabled={discardBusy} className="w-full">
                        {discardBusy ? 'Discarding...' : 'Discard quiz'}
                    </Button>
                </div>
            </div>
        </div>}
    </div>;
}
