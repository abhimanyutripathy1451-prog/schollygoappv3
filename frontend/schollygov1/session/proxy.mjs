import { createHash, randomBytes } from 'node:crypto';
import { isIP } from 'node:net';
import { DatabaseSync } from 'node:sqlite';

const cookieName = '__Host-schollygo_session';
const lifetime = 1_296_000;
const cookie = (value, seconds) =>
    `${cookieName}=${value}; Path=/; Max-Age=${seconds}; Secure; HttpOnly; SameSite=Lax`;
const digest = value => createHash('sha256').update(value).digest('hex');
const publicReads = new Set(['/curriculums', '/auth/check-mobile', '/auth/check-username', '/auth/check-invite-code']);
const publicWrites = new Set(['/auth/signup', '/auth/login', '/auth/verify-recovery', '/auth/reset-pin']);
const protectedAuth = new Set(['GET /auth/me', 'GET /auth/profile', 'PATCH /auth/profile',
    'POST /auth/logout', 'POST /auth/change-pin', 'POST /auth/recovery-code/regenerate']);

export function createSessionProxy({ origin, database, apiOrigin = 'https://api.schollygo.com', upstream = fetch, now = Date.now, behindIngress = false }) {
    const db = new DatabaseSync(database);
    db.exec(`
        CREATE TABLE IF NOT EXISTS sessions (
            hash TEXT PRIMARY KEY, username TEXT NOT NULL,
            token TEXT NOT NULL, deadline INTEGER NOT NULL, logout_pending INTEGER NOT NULL DEFAULT 0
        );
        CREATE INDEX IF NOT EXISTS by_user ON sessions(username);
        CREATE INDEX IF NOT EXISTS by_expiry ON sessions(deadline);
    `);
    if (!db.prepare('PRAGMA table_info(sessions)').all().some(column => column.name === 'logout_pending')) {
        db.exec('ALTER TABLE sessions ADD COLUMN logout_pending INTEGER NOT NULL DEFAULT 0');
    }
    const lookup = db.prepare('SELECT * FROM sessions WHERE hash = ? AND deadline > ?');
    const find = db.prepare('SELECT 1 FROM sessions WHERE hash = ? AND deadline > ? AND logout_pending = 0');
    const lock = db.prepare('UPDATE sessions SET logout_pending = 1 WHERE hash = ?');
    const remove = db.prepare('DELETE FROM sessions WHERE hash = ?');
    const revokeAll = db.prepare('DELETE FROM sessions WHERE username = ?');
    const expire = db.prepare('DELETE FROM sessions WHERE deadline <= ?');
    const insert = db.prepare('INSERT INTO sessions (hash, username, token, deadline) VALUES (?, ?, ?, ?)');
    expire.run(now());
    const cleanup = setInterval(() => expire.run(now()), 3600000).unref();
    // A PIN reset completing while a login is in flight must win.
    const pending = new Set();

    async function handle(req, res) {
        res.setHeader('Cache-Control', 'private, no-store');
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        function send(status, data = {}) {
            res.writeHead(status);
            res.end(status === 204 ? undefined : JSON.stringify(data));
        }
        const method = req.method;
        const [rawPath] = req.url.split('?');
        if (!rawPath.startsWith('/api/v2/') || /\\|#|%2f|%5c|%25/i.test(rawPath)) return send(404);
        const url = new URL(req.url, apiOrigin);
        if (url.pathname !== rawPath) return send(404);
        const path = rawPath.slice('/api/v2'.length);
        const isPublic = method === 'GET' ? publicReads.has(path) : method === 'POST' && publicWrites.has(path);
        const learning = /^\/(dashboard|accuracy|evidence|breadth|questions|subjects|chapters|topics|practice|quiz-sessions|quiz|curriculum)(\/|$)/.test(path);
        if (!isPublic && !protectedAuth.has(method + ' ' + path) && !(learning && ['GET','POST'].includes(method))) return send(404);
        const allowed = typeof origin === 'function' ? origin(req) : origin;
        // Reject before cookie lookup, including login, reset and bodyless logout.
        // No CORS preflight is granted to other origins.
        const site = req.headers['sec-fetch-site'];
        if (!allowed || (req.headers.origin !== undefined && req.headers.origin !== allowed)
            || (site && !['same-origin', 'none'].includes(site))) return send(403);
        if (method !== 'GET' && (req.headers.origin !== allowed
            || req.headers['x-schollygo-request'] !== '1'
            || (site && site !== 'same-origin'))) return send(403);
        const id = req.headers.cookie?.split(/;\s*/).find(v => v.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
        const hash = digest(id || '');
        const session = lookup.get(hash, now());
        const logout = path === '/auth/logout';
        if (logout && !session) {
            res.setHeader('Set-Cookie', cookie('', 0));
            return send(401);
        }
        if (session?.logout_pending && !logout) return send(isPublic ? 409 : 401);
        if (!isPublic && !session) return send(401);
        // Vite accepts direct connections. Only the private production listener sits
        // behind the student ingress, which replaces the client IP header.
        const ip = behindIngress ? req.headers['x-schollygo-client-ip'] : req.socket.remoteAddress;
        if (typeof ip !== 'string' || ip.includes('%') || !isIP(ip)) return send(400);
        const headers = { Accept: 'application/json', 'X-Forwarded-For': ip };
        if (!isPublic) headers.Authorization = 'Bearer ' + session.token;
        if (req.headers['x-local-hour']) headers['x-local-hour'] = req.headers['x-local-hour'];
        let body, payload;
        if (method !== 'GET') {
            let size = 0;
            const chunks = [];
            for await (const chunk of req) {
                size += chunk.length;
                if (size > 1024 * 1024) return send(413);
                chunks.push(chunk);
            }
            if (size) {
                if (req.headers['content-type']?.split(';')[0] !== 'application/json') return send(415);
                body = Buffer.concat(chunks).toString();
                try { payload = JSON.parse(body); } catch { return send(400); }
                headers['Content-Type'] = 'application/json';
            }
        }
        const issuing = path === '/auth/login' || path === '/auth/signup';
        // Retain the upstream credential solely for logout retries until confirmed or expired.
        if (logout) lock.run(hash);
        const attempt = { revokedUsers: new Set(), username: typeof payload?.username === 'string' ? payload.username.trim().toLowerCase() : '' };
        if ((issuing || path === '/auth/reset-pin') && !attempt.username) return send(400);
        const started = now();
        if (issuing) pending.add(attempt);
        try {
            const response = await upstream(url, { method, headers, body, redirect: 'error', signal: AbortSignal.timeout(20000) });
            const { status } = response;
            if (response.headers.has('retry-after')) res.setHeader('Retry-After', response.headers.get('retry-after'));
            if (logout) {
                const confirmed = status === 401 || status === 204 ||
                    (status === 200 && (await response.json())?.message === 'Logged out successfully');
                if (!confirmed) return send(response.ok ? 502 : status);
                remove.run(hash);
                res.setHeader('Set-Cookie', cookie('', 0));
                return send(200, { message: 'Logged out successfully' });
            }
            if (response.ok && (path === '/auth/change-pin' || path === '/auth/reset-pin')) {
                const username = path === '/auth/change-pin' ? session.username : attempt.username;
                revokeAll.run(username);
                for (const login of pending) login.revokedUsers.add(username);
                if (session?.username === username) res.setHeader('Set-Cookie', cookie('', 0));
            }
            if (status === 401 && path === '/auth/me') {
                remove.run(hash);
                return send(401);
            }
            const data = status === 204 ? null : await response.json();
            if (issuing && response.ok) {
                if (attempt.revokedUsers.has(data?.username) || (session && !find.get(hash, now()))) return send(401);
                const token = data?.access_token;
                const mobileLogin = path === '/auth/login' && /^[6-9][0-9]{9}$/.test(attempt.username)
                    && data?.mobile_login === true && typeof data.username === 'string'
                    && /^[a-z0-9_]{3,50}$/.test(data.username);
                if (!attempt.username || (!mobileLogin && data?.username !== attempt.username) || typeof token !== 'string' || !/^\S+$/.test(token)
                    || data.token_type?.toLowerCase() !== 'bearer' || !Number.isSafeInteger(data.expires_in) || data.expires_in <= 0) {
                    return send(502);
                }
                const value = randomBytes(32).toString('base64url');
                // Never outlive a shorter upstream grant. No read updates this deadline.
                const deadline = started + Math.min(lifetime, data.expires_in) * 1000;
                if (deadline <= now()) return send(401);
                remove.run(hash);
                insert.run(digest(value), data.username, token, deadline);
                res.setHeader('Set-Cookie', cookie(value, lifetime));
                return send(status, { username: data.username, ...(mobileLogin ? { mobile_login: true } : {}), ...(path === '/auth/signup' ?
                    { recovery_code: data.recovery_code, roll_number: data.roll_number } : {}) });
            }
            if (path === '/auth/me' && response.ok) {
                if (data?.username !== session.username || !find.get(hash, now())) return send(401);
                res.setHeader('X-Session-Remaining', String(session.deadline - now()));
            }
            if (!isPublic && path !== '/auth/change-pin' && !find.get(hash, now())) return send(401);
            return send(status, data);
        } finally {
            pending.delete(attempt);
        }
    }

    return {
        close() {
            clearInterval(cleanup);
            db.close();
        },
        handler(req, res) {
            return handle(req, res).catch(() => {
                if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'application/json' });
                res.end('{}');
            });
        }
    };
}
