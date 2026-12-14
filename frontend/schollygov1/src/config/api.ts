export const API_BASE = '/api/v2';
export const PENDING_LOGOUT = 'schollygo_logout_pending';

// Non-simple request header required by the same-origin session service.
export const WRITE_HEADERS = { 'X-SchollyGo-Request': '1' };

// Never queue a failed request. Only the dedicated logout path can bypass this lock.
export async function onlineFetch(url: string | URL, init?: RequestInit) {
    if (!navigator.onLine) throw new Error('You are offline. Reconnect and try again.');
    if (localStorage.getItem(PENDING_LOGOUT)) throw new Error('Server sign-out is pending.');
    const headers = new Headers(init?.headers);
    if ((init?.method ?? 'GET').toUpperCase() !== 'GET') {
        headers.set('X-SchollyGo-Request', WRITE_HEADERS['X-SchollyGo-Request']);
    }
    return fetch(url, { ...init, headers, mode: 'same-origin', credentials: 'same-origin', cache: 'no-store', redirect: 'error' });
}
