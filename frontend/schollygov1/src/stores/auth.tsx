import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { API_BASE, onlineFetch, PENDING_LOGOUT, WRITE_HEADERS } from '../config/api';
import { useAppStore } from './appStore';
import { migrateRecoveryFlags, signupRecoveryKey } from '../utils/signupRecovery';
import { User } from '../types';
import { getRankTitle } from '../utils/gamification';

type AuthenticatedFetch = (url: string, init?: RequestInit, confirmSessionOn401?: boolean) => Promise<Response>;
type ResumeStatus = 'checking' | 'failed' | null;
const BACKGROUND_LIMIT_MS = 5 * 60 * 1000;

interface AuthContextType {
    user: User | null;
    isLoading: boolean;
    restoreFailed: boolean;
    logoutPending: boolean;
    offline: boolean;
    restoreSession: () => Promise<void>;
    resumeStatus: ResumeStatus;
    checkResume: () => Promise<void>;
    updateUser: (data: Partial<User>) => void;
    fetchUser: () => Promise<boolean>;
    startSession: (username: string, source?: 'login' | 'signup') => Promise<boolean>;
    authenticatedFetch: AuthenticatedFetch;
    signOut: () => Promise<boolean>;
    logout: () => void;
}

const AuthContext = createContext<AuthContextType | null>(null);
const SESSION_EVENT = 'schollygo_session_change';

function retireTokens() {
    for (const key of ['schollygo_session', 'schollygo_session_expires_at', 'token', 'access_token', 'student_id']) {
        localStorage.removeItem(key);
        sessionStorage.removeItem(key);
    }
}

function request(url: string, init?: RequestInit) {
    const destination = new URL(url, window.location.href);
    if (destination.origin !== location.origin || destination.username || destination.password
        || !destination.pathname.startsWith(API_BASE + '/') || /%2f|%5c/i.test(destination.pathname)) {
        throw new TypeError('Authenticated requests must target the same-origin V2 API.');
    }
    const headers = new Headers(init?.headers);
    headers.delete('Authorization');
    return onlineFetch(destination, { ...init, headers, credentials: 'same-origin', cache: 'no-store', redirect: 'error' });
}

export const useAuthStore = () => {
    const context = useContext(AuthContext);
    if (!context) throw new Error('useAuthStore must be used within an AuthProvider');
    return context;
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const [user, setUser] = useState<User | null>(null);
    const [logoutPending, setLogoutPending] = useState(() => !!localStorage.getItem(PENDING_LOGOUT));
    const [offline, setOffline] = useState(() => !navigator.onLine);
    const [isLoading, setIsLoading] = useState(true);
    const [restoreFailed, setRestoreFailed] = useState(false);
    const [expiresAt, setExpiresAt] = useState(0);
    const [resumeStatus, setResumeStatus] = useState<ResumeStatus>(null);
    const hiddenSince = useRef<number | null>(null);
    const resumeAttempt = useRef(0);
    // Block requests synchronously, even before React commits the modal.
    const resumeLock = useRef<ResumeStatus>(null);
    const setResumeLock = useCallback((status: ResumeStatus) => {
        resumeLock.current = status;
        setResumeStatus(status);
    }, []);
    const markerMigration = useRef<Promise<void> | null>(null);
    const pendingSignOut = useRef<Promise<boolean> | null>(null);
    const restoreAttempt = useRef(0);
    const pendingRestore = useRef<Promise<void> | null>(null);
    const expectedUsername = useRef<string | undefined>(undefined);

    const logout = useCallback(() => {
        restoreAttempt.current++;
        pendingRestore.current = null;
        expectedUsername.current = undefined;
        hiddenSince.current = null;
        setResumeLock(null);
        setExpiresAt(0);
        setRestoreFailed(false);
        setIsLoading(false);
        setUser(null);
        useAppStore.setState({ chaptersCache: {}, selectedChapter: null, selectedSubject: 'math' });
    }, [setResumeLock]);

    const authenticatedFetch: AuthenticatedFetch = useCallback(async (url, init, confirmSessionOn401 = false) => {
        if (resumeLock.current || (hiddenSince.current !== null && Date.now() - hiddenSince.current >= BACKGROUND_LIMIT_MS)) {
            throw new Error('Session verification is required. Please retry after verification.');
        }
        if (localStorage.getItem(PENDING_LOGOUT)) return new Response(null, { status: 401 });
        const attempt = restoreAttempt.current;
        const response = await request(url, init);
        if (attempt !== restoreAttempt.current) return new Response(null, { status: 401 });
        if (response.status === 401) {
            if (confirmSessionOn401) {
                const check = await request(API_BASE + '/auth/me', { signal: AbortSignal.timeout(10000) });
                if (attempt !== restoreAttempt.current) return new Response(null, { status: 401 });
                if (check.status === 401) logout();
                else if (!check.ok) throw new Error('Could not verify your session. Please try again.');
            } else logout();
        }
        return response;
    }, [logout]);

    // The server supplies the time left on the original grant. A later check can only shorten it.
    const observeDeadline = useCallback((response: Response, started: number) => {
        const remaining = Number(response.headers.get('X-Session-Remaining'));
        if (remaining > 0) {
            const deadline = started + remaining;
            setExpiresAt(previous => previous ? Math.min(previous, deadline) : deadline);
        }
    }, []);

    const fetchUser = useCallback(async () => {
        const attempt = restoreAttempt.current;
        try {
            const started = Date.now();
            const response = await authenticatedFetch(API_BASE + '/auth/me', { signal: AbortSignal.timeout(10000) });
            if (!response.ok) return false;
            const data = await response.json();
            if (attempt !== restoreAttempt.current || typeof data?.username !== 'string' || !data.username.trim()
                || (expectedUsername.current && data.username !== expectedUsername.current)) return false;
            await markerMigration.current;
            const marker = await signupRecoveryKey(data.username);
            if (attempt !== restoreAttempt.current) return false;
            expectedUsername.current = undefined;
            observeDeadline(response, started);
            setUser({
                id: data.id || data.student_id,
                username: data.username,
                signupRecoveryKey: marker,
                mobile: typeof data.mobile === 'string' ? data.mobile : undefined,
                fullName: data.full_name,
                curriculum_code: data.curriculum_code,
                grade: data.grade,
                xp: data.total_xp,
                avatar: data.avatar_seed || data.username,
                avatar_seed: data.avatar_seed,
                avatar_url: data.avatar_url,
                total_xp: data.total_xp,
                current_streak: data.current_streak,
                level: data.computed_level || 1,
                rankTitle: getRankTitle(data.computed_level || 1),
                nextLevelXp: data.next_level_xp || 2000,
                xpWithinLevel: data.xpWithinLevel ?? data.total_xp ?? 0,
                progress: data.level_progress_percentage || 0,
                streak: data.current_streak || 0,
            });
            return true;
        } catch {
            return false;
        }
    }, [authenticatedFetch, observeDeadline]);

    const signOut = useCallback(() => {
        if (pendingSignOut.current) return pendingSignOut.current;
        localStorage.setItem(PENDING_LOGOUT, '1');
        setLogoutPending(true);
        logout();
        if (!navigator.onLine) return Promise.resolve(false);
        setIsLoading(true);
        // No credentials or original request body are saved for retry. The browser sends its cookie.
        const pending = fetch(API_BASE + '/auth/logout', {
            method: 'POST', headers: WRITE_HEADERS, mode: 'same-origin', credentials: 'same-origin', cache: 'no-store', redirect: 'error',
            signal: AbortSignal.timeout(10000)
        }).then(async response => {
            if (response.status !== 401 && response.status !== 204 &&
                (response.status !== 200 || (await response.json())?.message !== 'Logged out successfully')) return false;
            localStorage.removeItem(PENDING_LOGOUT);
            setLogoutPending(false);
            return true;
        }).catch(() => false).finally(() => {
            pendingSignOut.current = null;
            setIsLoading(false);
        });
        pendingSignOut.current = pending;
        return pending;
    }, [logout]);

    const restoreSession = useCallback(() => {
        if (localStorage.getItem(PENDING_LOGOUT)) return signOut().then(() => {});
        if (pendingRestore.current) return pendingRestore.current;
        const attempt = ++restoreAttempt.current;
        setUser(null);
        setIsLoading(true);
        setRestoreFailed(false);
        const promise = fetchUser().then(restored => {
            if (attempt !== restoreAttempt.current) return;
            pendingRestore.current = null;
            setRestoreFailed(!restored);
            setIsLoading(false);
        });
        pendingRestore.current = promise;
        return promise;
    }, [fetchUser, signOut]);

    useEffect(() => {
        retireTokens();
        sessionStorage.removeItem('dismissed_notices');
        markerMigration.current ??= migrateRecoveryFlags();
        void restoreSession();
        const handleStorage = (event: StorageEvent) => {
            if (event.key === PENDING_LOGOUT) {
                logout();
                setLogoutPending(!!event.newValue);
            }
            if (event.key === SESSION_EVENT) {
                logout();
                void restoreSession();
            }
        };
        window.addEventListener('storage', handleStorage);
        return () => {
            window.removeEventListener('storage', handleStorage);
        };
    }, [restoreSession, logout]);

    const checkResume = useCallback(async (newSuspension = false) => {
        if (!user || pendingSignOut.current || (!newSuspension && resumeLock.current === 'checking')) return;
        if (localStorage.getItem(PENDING_LOGOUT)) return void signOut();
        const started = Date.now();
        if (expiresAt && started >= expiresAt) return logout();
        const session = restoreAttempt.current;
        const attempt = ++resumeAttempt.current;
        const current = () => session === restoreAttempt.current && attempt === resumeAttempt.current;
        setResumeLock('checking');
        try {
            const response = await request(API_BASE + '/auth/me', { signal: AbortSignal.timeout(10000) });
            if (!current()) return;
            if (response.status === 401) return logout();
            if (!response.ok) return setResumeLock('failed');
            const profile = await response.json();
            if (!current()) return;
            if (typeof profile?.username !== 'string' || !profile.username.trim()) return setResumeLock('failed');
            // A different account may have signed in while this page was suspended.
            const id = profile.id ?? profile.student_id;
            if (profile.username !== user.username || (user.id != null && id !== user.id)
                || (expiresAt && Date.now() >= expiresAt)) return logout();
            observeDeadline(response, started);
            setResumeLock(null);
        } catch {
            if (current()) setResumeLock('failed');
        }
    }, [user, expiresAt, logout, signOut, observeDeadline, setResumeLock]);

    useEffect(() => {
        const hide = () => {
            if (user) hiddenSince.current ??= Date.now();
        };
        const resume = () => {
            if (document.visibilityState === 'hidden') return;
            const since = hiddenSince.current;
            hiddenSince.current = null;
            if (localStorage.getItem(PENDING_LOGOUT)) return void signOut();
            if (!user) return;
            if (expiresAt && Date.now() >= expiresAt) return logout();
            if (since !== null && Date.now() - since >= BACKGROUND_LIMIT_MS) {
                // A check started before this suspension cannot validate the new resume.
                void checkResume(true);
            } else if (resumeLock.current === 'failed' && navigator.onLine) {
                void checkResume();
            }
        };
        const visibility = () => document.visibilityState === 'hidden' ? hide() : resume();
        let reconnectTimer: number | undefined;
        const disconnect = () => {
            window.clearTimeout(reconnectTimer);
            setOffline(true);
        };
        const reconnect = () => {
            // The page can receive "online" before the service worker has network access.
            window.clearTimeout(reconnectTimer);
            reconnectTimer = window.setTimeout(() => {
                setOffline(false);
                if (localStorage.getItem(PENDING_LOGOUT)) return void signOut();
                if (restoreFailed) return void restoreSession();
                resume();
            }, 250);
        };
        if (offline && navigator.onLine) reconnect();
        if (document.visibilityState === 'hidden') hide();
        document.addEventListener('visibilitychange', visibility);
        window.addEventListener('pagehide', hide);
        window.addEventListener('pageshow', resume);
        window.addEventListener('offline', disconnect);
        window.addEventListener('online', reconnect);
        return () => {
            window.clearTimeout(reconnectTimer);
            document.removeEventListener('visibilitychange', visibility);
            window.removeEventListener('pagehide', hide);
            window.removeEventListener('pageshow', resume);
            window.removeEventListener('offline', disconnect);
            window.removeEventListener('online', reconnect);
        };
    }, [user, expiresAt, checkResume, logout, signOut, restoreFailed, restoreSession, offline]);

    const startSession = async (username: string, source: 'login' | 'signup' = 'login') => {
        if (!username || !navigator.onLine || pendingSignOut.current || localStorage.getItem(PENDING_LOGOUT)) return false;
        logout();
        const attempt = restoreAttempt.current;
        expectedUsername.current = username;
        localStorage.setItem(SESSION_EVENT, String(Date.now()));
        const restored = await fetchUser();
        // A session 401 already cleared this attempt. Signup owns its recovery screen and retry.
        if (!restored && source === 'login' && attempt === restoreAttempt.current) setRestoreFailed(true);
        return restored;
    };

    const clearAfterPinUpdate = () => {
        logout();
        localStorage.setItem(SESSION_EVENT, String(Date.now()));
    };

    useEffect(() => {
        if (!expiresAt) return;
        const timer = window.setTimeout(logout, Math.max(0, expiresAt - Date.now()));
        return () => window.clearTimeout(timer);
    }, [expiresAt, logout]);

    const updateUser = (data: Partial<User>) => {
        setUser(previous => previous ? { ...previous, ...data } : null);
    };

    return (
        <AuthContext.Provider value={{ user, isLoading, logoutPending, offline, restoreFailed, restoreSession, resumeStatus, checkResume, updateUser, fetchUser, startSession, authenticatedFetch, signOut, logout: clearAfterPinUpdate }}>
            {children}
        </AuthContext.Provider>
    );
};
