import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Check, ClipboardList, Home, Loader2, Play, RotateCcw, TriangleAlert, X } from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { useAuthStore } from '../../stores/auth';

type Option = { id: string; text: string | null; image_url: string | null };
type Question = {
    issued_question_id: number;
    question_id?: number;
    sequence_order: number;
    question_text: string;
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
type ReviewedAnswer = { question: Question; selected_option_ids: string[] };

function errorMessage(data: any, status: number): string {
    const detail = data?.detail;
    if (typeof detail === 'string') return detail;
    if (typeof detail?.message === 'string') return detail.message;
    if (typeof data?.message === 'string') return data.message;
    return `Quiz request failed (${status}).`;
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
        const answers = [...(answerFeedback?.correct_option_ids || []), ...(answerFeedback?.correct_answers || [])];
        const ids = new Set<string>();
        for (const answer of answers) {
            const value = typeof answer === 'object' ? answer?.id || answer?.text : String(answer);
            if (!value) continue;
            const normalizedId = value.startsWith('opt_') ? value : `opt_${value}`;
            const option = currentQuestion.options.find(item =>
                item.id === value || item.id === normalizedId || item.text === value);
            if (option) ids.add(option.id);
        }
        if (ids.size === 0 && answerFeedback?.is_correct === true) {
            selected.forEach(id => ids.add(id));
        }
        return ids;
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
            setReviewedAnswers(previous => {
                const answer = { question, selected_option_ids: payload.selected_option_ids };
                const index = previous.findIndex(item => item.question.issued_question_id === question.issued_question_id);
                if (index < 0) return [...previous, answer];
                return previous.map((item, position) => position === index ? answer : item);
            });
            setFeedback(data.feedback || null);
            setUpcoming(data.next_question || null);
            setReadyToComplete(data.ready_to_complete);
            setPhase('feedback');
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : 'Unable to submit answer.');
        } finally {
            busy.current = false;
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
        } else {
            setError('The next question is unavailable.');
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
        return <div className="min-h-screen bg-bg-app text-white flex items-center justify-center px-4 py-12">
            <div className="relative w-full max-w-md rounded-[2.5rem] border border-brand-primary/30 bg-bg-surface px-8 py-9 shadow-[0_20px_70px_rgba(0,0,0,0.35)]">
                <button type="button" onClick={requestLeave} aria-label="Leave quiz"
                    className="absolute right-5 top-5 rounded-lg p-1 text-text-secondary hover:bg-white/10 hover:text-white"><X className="h-5 w-5" /></button>
                <div className="mb-7 flex h-20 w-20 items-center justify-center rounded-full border border-brand-primary/10 bg-slate-950 text-brand-primary shadow-[0_0_24px_rgba(250,204,21,0.12)]">
                    <Play className="h-9 w-9 fill-none" strokeWidth={2.5} />
                </div>
                <div className="text-center">
                    <h1 className="text-3xl font-black text-white">{topic?.title || 'Topic Practice'}</h1>
                    <span className="mt-6 inline-block rounded-full border border-white/20 px-4 py-1 text-xs font-black uppercase tracking-wide text-white">Practice Mode</span>
                    <p className="mt-4 text-sm font-bold leading-relaxed text-text-secondary">Practise and earn XP<br />Immediate feedback</p>
                </div>
                <div className="mt-8 flex min-h-14 w-full items-center justify-center rounded-2xl bg-brand-primary/60 px-4 text-sm font-black uppercase tracking-widest text-black" aria-live="polite">
                    Starting in {countdown}...
                </div>
            </div>
        </div>;
    }

    return <div className="min-h-screen bg-bg-app px-4 py-6 text-white sm:px-6 md:py-8">
        <div className="mx-auto w-full max-w-[832px]">
            {(phase === 'question' || phase === 'feedback') && question ? <>
                <div className="flex items-center justify-between gap-4 text-xs font-black uppercase tracking-widest text-blue-300">
                    <span>Question {question.sequence_order} / {totalQuestions}</span>
                    <div className="flex items-center gap-4">
                        <button type="button" disabled={!question.question_id} onClick={() => { setReportStatus(null); setReportOpen(true); }}
                            className="flex items-center gap-1.5 text-blue-300 hover:text-brand-primary disabled:cursor-not-allowed disabled:opacity-40">
                            <TriangleAlert className="h-4 w-4" /> Report
                        </button>
                        <button type="button" onClick={requestLeave} disabled={busy.current} aria-label="Leave quiz"
                            className="rounded-lg p-1 text-text-secondary hover:bg-white/10 hover:text-white disabled:opacity-40">
                            <X className="h-5 w-5" />
                        </button>
                    </div>
                </div>
                <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-white/10" role="progressbar"
                    aria-valuenow={question.sequence_order - 1} aria-valuemin={0} aria-valuemax={totalQuestions}>
                    <div className="h-full rounded-full bg-brand-primary transition-all duration-500"
                        style={{ width: `${100 * (question.sequence_order - 1) / totalQuestions}%` }} />
                </div>
                <h1 className="mt-9 text-2xl font-black leading-tight tracking-tight text-white sm:text-3xl">{question.question_text}</h1>
                <p className="mt-2 text-sm font-black uppercase tracking-wide text-brand-primary">
                    {question.question_type === 'msq' ? 'Select all that apply' : 'Select one answer'}
                </p>
                {question.question_image_url && <img src={question.question_image_url} alt="Question reference" className="mt-6 max-h-72 rounded-xl object-contain" />}
                <div className="mt-8 space-y-4">
                    {question.options.map(option => {
                        const isSelected = selected.includes(option.id);
                        const isCorrect = phase === 'feedback' && correctOptionIds(question, feedback).has(option.id);
                        const isWrongSelection = phase === 'feedback' && feedback?.is_correct === false && isSelected && !isCorrect;
                        return <button key={option.id} type="button" disabled={phase === 'feedback' || busy.current}
                            aria-pressed={isSelected}
                            onClick={() => setSelected(current => question.question_type === 'msq'
                                ? current.includes(option.id) ? current.filter(id => id !== option.id) : [...current, option.id]
                                : [option.id])}
                            className={`flex min-h-[72px] w-full items-center gap-4 rounded-3xl border-2 px-5 py-4 text-left text-base font-bold transition-colors sm:text-lg ${
                                isCorrect ? 'border-semantic-success bg-semantic-success/10' :
                                isWrongSelection ? 'border-semantic-error bg-semantic-error/10' :
                                isSelected ? 'border-brand-primary bg-brand-primary/10' :
                                'border-white/5 bg-slate-900/80 hover:border-brand-primary/40'
                            }`}>
                            <span aria-hidden="true" className={`flex h-6 w-6 shrink-0 items-center justify-center border-2 ${question.question_type === 'msq' ? 'rounded-md' : 'rounded-full'} ${
                                isCorrect ? 'border-semantic-success text-semantic-success' :
                                isWrongSelection ? 'border-semantic-error text-semantic-error' :
                                isSelected ? 'border-brand-primary text-brand-primary' : 'border-slate-500'
                            }`}>
                                {isCorrect ? <Check className="h-4 w-4" strokeWidth={3} /> :
                                    isWrongSelection ? <X className="h-4 w-4" strokeWidth={3} /> :
                                    isSelected ? <Check className="h-4 w-4" strokeWidth={3} /> : null}
                            </span>
                            <span className="min-w-0 flex-1">{option.text}</span>
                            {option.image_url && <img src={option.image_url} alt={`Option ${option.id}`} className="max-h-28 max-w-32 object-contain" />}
                        </button>;
                    })}
                </div>
                {phase === 'feedback' && feedback && <div className="mt-6 rounded-2xl border-2 border-brand-primary/40 bg-slate-900/80 p-5 sm:p-6">
                    {feedback.explanation ? <>
                        <p className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-brand-primary">
                            <AlertCircle className="h-4 w-4" /> Explanation
                        </p>
                        <p className="mt-3 text-sm leading-relaxed text-white sm:text-base">{feedback.explanation}</p>
                    </> : <p className="font-bold">{feedback.is_correct ? 'Correct' : 'Not quite'}</p>}
                </div>}
                {phase === 'feedback' && isChapterQuiz && !feedback &&
                    <p className="mt-6 rounded-2xl bg-bg-surface p-5 text-text-secondary">Answer saved. Results appear when the Chapter Quiz is complete.</p>}
                {error && <p role="alert" className="mt-5 text-semantic-error">{error}</p>}
                {reportStatus && !reportOpen && <p role="status" className="mt-5 text-text-secondary">{reportStatus}</p>}
                <button type="button" disabled={busy.current || (phase === 'question' && selected.length === 0)}
                    onClick={() => phase === 'question' ? void submitAnswer(selected) : continueRound()}
                    className="mt-8 flex min-h-14 w-full items-center justify-center rounded-xl bg-brand-primary px-5 text-sm font-black uppercase tracking-widest text-black transition-colors hover:bg-yellow-300 disabled:cursor-not-allowed disabled:opacity-50">
                    {phase === 'question' ? 'Check Answer' : readyToComplete ? 'Finish and Save Result' : 'Next Question'}
                </button>
            </> : phase === 'result' && result ? <div className="mx-auto flex min-h-[80vh] max-w-2xl flex-col items-center justify-center py-12 text-center">
                <h1 className="max-w-2xl text-4xl font-black leading-tight tracking-tight text-white sm:text-5xl">
                    {result.score / result.total_questions >= 0.8 ? 'Excellent Work!' : 'Keep Going! Practice Makes Perfect.'}
                </h1>
                <p className="mt-3 text-xs font-black uppercase tracking-widest text-blue-300">{isChapterQuiz ? chapter?.title || 'Chapter Quiz' : topic?.title || 'Topic Practice'}</p>
                <div className="mt-8 w-full max-w-md rounded-[2rem] border border-white/10 bg-slate-900/80 px-6 py-7 shadow-xl">
                    <h2 className="text-xl font-black text-white">{isChapterQuiz ? 'Chapter Quiz Result' : 'Practice Result'}</h2>
                    <p className="mt-5 text-xs font-black uppercase tracking-wider text-blue-300">Accuracy: {result.score} / {result.total_questions} correct</p>
                    <div className="mt-4 h-4 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuenow={result.score}
                        aria-valuemin={0} aria-valuemax={result.total_questions} aria-label="Quiz score">
                        <div className="h-full bg-brand-primary" style={{ width: `${100 * result.score / result.total_questions}%` }} />
                    </div>
                    <p className="mt-4 text-sm font-black text-white">{Math.round(100 * result.score / result.total_questions)}% correct this round</p>
                    <p className="mt-3 text-sm text-blue-300">{result.score === result.total_questions
                        ? 'Great work! You answered every question correctly.'
                        : 'Review your answers and keep practising.'}</p>
                    <p className="mt-3 text-sm font-bold text-brand-primary">{result.earned_xp} XP earned</p>
                    {result.reward?.cap_limited_reason && (
                        <p className="mt-2 text-xs text-text-secondary">XP was limited by today’s reward policy.</p>
                    )}
                </div>
                <div className="mt-8 flex w-full max-w-md flex-col gap-3">
                    <button type="button" onClick={playAgain}
                        className="flex min-h-14 w-full items-center justify-center gap-2 rounded-xl bg-brand-primary px-5 text-sm font-black uppercase tracking-widest text-black hover:bg-yellow-300">
                        <RotateCcw className="h-5 w-5" /> Play Again
                    </button>
                    <button type="button" onClick={() => { setReviewIndex(0); setPhase('review'); }} disabled={reviewedAnswers.length === 0}
                        className="flex min-h-14 w-full items-center justify-center gap-2 rounded-xl border border-white/10 px-5 text-sm font-black uppercase tracking-widest text-blue-300 hover:border-brand-primary/40 disabled:opacity-40">
                        <ClipboardList className="h-5 w-5" /> Review Answers
                    </button>
                    <button type="button" onClick={requestLeave}
                        className="flex min-h-14 w-full items-center justify-center gap-2 text-sm font-black uppercase tracking-widest text-blue-300 hover:text-white">
                        <Home className="h-5 w-5" /> Back to Chapter
                    </button>
                </div>
            </div> : phase === 'review' && result ? <div className="mx-auto max-w-2xl py-8">
                <div className="flex items-center justify-between gap-4">
                    <h1 className="text-2xl font-black">Review Answers</h1>
                    <button type="button" onClick={() => setPhase('result')} aria-label="Back to result"
                        className="rounded-lg p-2 text-text-secondary hover:bg-white/10 hover:text-white"><X className="h-5 w-5" /></button>
                </div>
                {(() => {
                    const item = reviewedAnswers[reviewIndex];
                    if (!item) return <p className="mt-6 text-text-secondary">No answers are available to review.</p>;
                    const outcome = result.results.find(row => row.issued_question_id === item.question.issued_question_id);
                    const correctIds = correctOptionIds(item.question, { is_correct: outcome?.is_correct ?? null,
                        correct_answers: outcome?.correct_answers });
                    return <div className="mt-7 space-y-5">
                        <p className="text-xs font-black uppercase tracking-widest text-blue-300">Question {reviewIndex + 1} / {reviewedAnswers.length}</p>
                        <h2 className="text-xl font-black leading-snug sm:text-2xl">{item.question.question_text}</h2>
                        {item.question.question_image_url && <img src={item.question.question_image_url} alt="Question reference" className="max-h-72 rounded-xl object-contain" />}
                        <div className="space-y-3">
                            {item.question.options.map(option => {
                                const correct = correctIds.has(option.id);
                                const chosen = item.selected_option_ids.includes(option.id);
                                return <div key={option.id} className={`flex items-center gap-3 rounded-2xl border-2 px-4 py-3 font-bold ${
                                    correct ? 'border-semantic-success bg-semantic-success/10' :
                                    chosen ? 'border-semantic-error bg-semantic-error/10' : 'border-white/5 bg-slate-900/80'
                                }`}>
                                    {correct ? <Check className="h-5 w-5 text-semantic-success" /> : chosen ? <X className="h-5 w-5 text-semantic-error" /> : <span className="h-5 w-5" />}
                                    <span className="flex-1">{option.text}</span>
                                    {option.image_url && <img src={option.image_url} alt={`Option ${option.id}`} className="max-h-24 max-w-28 object-contain" />}
                                </div>;
                            })}
                        </div>
                        {outcome?.explanation && <div className="rounded-2xl border-2 border-brand-primary/40 bg-slate-900/80 p-5">
                            <p className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-brand-primary"><AlertCircle className="h-4 w-4" /> Explanation</p>
                            <p className="mt-3 text-sm leading-relaxed text-white">{outcome.explanation}</p>
                        </div>}
                        <div className="flex gap-3">
                            <Button variant="secondary" onClick={() => setReviewIndex(value => value - 1)} disabled={reviewIndex === 0}>Previous</Button>
                            <Button onClick={() => reviewIndex + 1 === reviewedAnswers.length ? setPhase('result') : setReviewIndex(value => value + 1)}>
                                {reviewIndex + 1 === reviewedAnswers.length ? 'Back to Result' : 'Next'}
                            </Button>
                        </div>
                    </div>;
                })()}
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
        {reportOpen && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
            <div role="dialog" aria-modal="true" aria-label="Report question" className="w-full max-w-md space-y-4 rounded-3xl border border-white/10 bg-bg-surface p-6 shadow-2xl">
                <h2 className="text-xl font-black">Report this question</h2>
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
                <div className="flex gap-3">
                    <Button onClick={() => void submitReport()} disabled={reportSending}>{reportSending ? 'Sending...' : 'Send report'}</Button>
                    <Button variant="secondary" onClick={() => setReportOpen(false)} disabled={reportSending}>Cancel</Button>
                </div>
            </div>
        </div>}
        {discardOpen && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
            <div role="dialog" aria-modal="true" aria-labelledby="discard-title"
                className="w-full max-w-md rounded-3xl border border-brand-primary/30 bg-bg-surface p-6 text-center shadow-2xl sm:p-8">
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
