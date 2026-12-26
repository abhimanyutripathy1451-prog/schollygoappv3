import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer } from 'node:http';
import { createSessionProxy } from '../session/proxy.mjs';

const origin = 'https://app.schollygo.com';
const lifetime = 1296000;
const first = { username: 'first' };

async function setup(t, logoutResponse = () => new Response(null, { status: 204 }), behindIngress = false) {
    let now = 1000;
    const calls = [];
    const proxy = createSessionProxy({
        origin, behindIngress, database: ':memory:', now: () => now,
        async upstream(url, init) {
            assert.equal(url.origin, 'https://api.schollygo.com');
            calls.push({ url, init });
            const payload = JSON.parse(init.body || '{}');
            if (url.pathname.endsWith('/verify-recovery')) return Response.json({ verified: true, username: 'first' });
            if (payload.reject) return Response.json({}, { status: 401 });
            if (url.pathname.endsWith('/login') || url.pathname.endsWith('/signup')) {
                const mobile = payload.username === '9876543210';
                if (mobile) payload.username = 'first';
                return Response.json({ username: payload.username, mobile_login: mobile, token_type: 'bearer',
                    access_token: 'secret-' + payload.username, expires_in: payload.duration ?? lifetime * 2,
                    recovery_code: 'fixture-code', refresh_token: 'private' });
            }
            if (url.pathname.endsWith('/me')) return Response.json({ username: init.headers.Authorization.slice(14) });
            if (url.pathname.endsWith('/logout')) return logoutResponse();
            return Response.json({ login_required: true, recovery_code: 'fixture-new' });
        }
    });
    const server = createServer(proxy.handler);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => { server.close(); proxy.close(); });
    async function call(path, cookie = '', payload, from = origin, extra = {}) {
        const res = await fetch('http://127.0.0.1:' + server.address().port + '/api/v2/auth/' + path, {
            method: payload ? 'POST' : 'GET',
            headers: { ...(from && { origin: from }), cookie, 'Content-Type': 'application/json', 'X-SchollyGo-Request': '1', ...extra },
            body: JSON.stringify(payload)
        });
        assert.match(res.headers.get('cache-control'), /no-store/);
        assert.equal(res.headers.get('access-control-allow-credentials'), null);
        assert.equal(res.headers.get('access-control-allow-origin'), null);
        const setCookie = res.headers.get('set-cookie');
        return { status: res.status, data: await res.json(), setCookie,
            cookie: setCookie?.split(';')[0], remaining: Number(res.headers.get('x-session-remaining')) };
    }
    return { call, calls, advance: ms => { now += ms; } };
}

test('login and signup issue opaque host cookies and strip upstream secrets', async t => {
    const { call, calls } = await setup(t);
    const signup = await call('signup', '', first);
    assert.deepEqual(signup.data, { ...first, recovery_code: 'fixture-code' });
    const login = await call('login', signup.cookie, first);
    assert.deepEqual(login.data, first);
    for (const result of [signup, login]) {
        assert.match(result.setCookie, /^__Host-schollygo_session=[A-Za-z0-9_-]{43}; Path=\/; Max-Age=1296000; Secure; HttpOnly; SameSite=Lax$/);
    }
    assert.notEqual(signup.cookie, login.cookie);
    assert.equal((await call('me', signup.cookie)).status, 401);
    assert.equal((await call('me', login.cookie)).status, 200);
    assert.equal(calls.at(-1).init.headers.Authorization, 'Bearer secret-first');
    assert.equal(calls.at(-1).init.headers.cookie, undefined);
});

test('activity never extends the absolute deadline or a shorter upstream grant', async t => {
    const { call, advance } = await setup(t);
    for (const duration of [lifetime * 2, 72]) {
        const { cookie } = await call('login', '', { ...first, duration });
        advance(Math.min(duration, lifetime) * 1000 - 1);
        const profile = await call('me', cookie);
        assert.equal(profile.remaining, 1);
        assert.equal(profile.setCookie, null);
        advance(1);
        assert.equal((await call('me', cookie)).status, 401);
    }
});

test('failed logout locks the session but retains the upstream credential until revocation', async t => {
    let tries = 0;
    const { call, calls } = await setup(t, () => {
        tries++;
        if (tries === 1) throw new Error('offline');
        if (tries === 2) return Response.json({});
        return Response.json({ message: 'Logged out successfully' });
    });
    const { cookie } = await call('login', '', first);
    for (let attempt = 0; attempt < 2; attempt++) {
        const result = await call('logout', cookie, {});
        assert.equal(result.status, 502);
        assert.equal(result.setCookie, null);
        assert.equal((await call('me', cookie)).status, 401);
        assert.equal((await call('login', cookie, first)).status, 409);
    }
    assert.match((await call('logout', cookie, {})).setCookie, /Max-Age=0/);
    assert.equal(tries, 3);
    assert.equal(calls.at(-1).init.headers.Authorization, 'Bearer secret-first');
    assert.equal((await call('me', cookie)).status, 401);
});

test('expiry clears a pending logout without using an expired upstream token', async t => {
    const { call, advance, calls } = await setup(t, () => Response.json({}, { status: 503 }));
    const { cookie } = await call('login', '', first);
    assert.equal((await call('logout', cookie, {})).status, 503);
    advance(lifetime * 1000);
    const result = await call('logout', cookie, {});
    assert.equal(result.status, 401);
    assert.match(result.setCookie, /Max-Age=0/);
    assert.equal(calls.length, 2);
});

test('regeneration retains both sessions and logout revokes one', async t => {
    const { call, calls } = await setup(t);
    const a = await call('login', '', first);
    const b = await call('login', '', first);
    const regen = await call('recovery-code/regenerate', a.cookie, {});
    assert.equal(regen.status, 200);
    assert.equal(regen.setCookie, null);
    assert.equal((await call('me', a.cookie)).status, 200);
    assert.match((await call('logout', a.cookie, {})).setCookie, /Max-Age=0/);
    assert.equal(calls.at(-1).url.pathname, '/api/v2/auth/logout');
    assert.equal((await call('me', a.cookie)).status, 401);
    assert.equal((await call('me', b.cookie)).status, 200);
});

for (const action of ['change-pin', 'reset-pin']) {
    test(action + ' revokes all and only the matching student sessions on success', async t => {
        const { call } = await setup(t);
        const a = await call('login', '', first);
        const b = await call('login', '', first);
        const other = await call('login', '', { username: 'second' });
        const current = action === 'change-pin' ? a.cookie : '';
        assert.equal((await call(action, current, { ...first, reject: true })).status, 401);
        assert.equal((await call('me', a.cookie)).status, 200);
        assert.equal((await call(action, current, first)).status, 200);
        assert.equal((await call('me', a.cookie)).status, 401);
        assert.equal((await call('me', b.cookie)).status, 401);
        assert.equal((await call('me', other.cookie)).status, 200);
    });
}

test('reject cross-origin writes and unauthenticated protected requests before forwarding', async t => {
    const { call, calls } = await setup(t);
    for (const from of ['', 'null', 'https://another.example', 'https://api.schollygo.com']) {
        assert.equal((await call('login', '', first, from)).status, 403);
    }
    for (const extra of [{ 'X-SchollyGo-Request': '' }, { 'Sec-Fetch-Site': 'same-site' }]) {
        assert.equal((await call('logout', '', {}, origin, extra)).status, 403);
    }
    assert.equal((await call('me')).status, 401);
    assert.equal(calls.length, 0);
});

test('mobile login binds the session to the canonical username', async t => {
    const { call } = await setup(t);
    const login = await call('login', '', { username: '9876543210' });
    assert.deepEqual(login.data, { username: 'first', mobile_login: true });
    assert.equal((await call('me', login.cookie)).data.username, 'first');
    assert.equal((await call('signup', '', { username: '9876543210' })).status, 502);
});

test('recovery verification works without a cookie and leaves existing sessions active', async t => {
    const { call } = await setup(t);
    const session = await call('login', '', first);
    const payload = { identifier: '9876543210', recovery_code: 'fixture-code' };
    const result = await call('verify-recovery', '', payload);
    assert.deepEqual(result.data, { verified: true, username: 'first' });
    assert.equal(result.setCookie, null);
    assert.equal((await call('me', session.cookie)).status, 200);
    assert.equal((await call('verify-recovery', '', payload, 'https://invalid.example')).status, 403);
});

test('direct sessions ignore all client-provided proxy headers', async t => {
    const { call, calls } = await setup(t);
    await call('login', '', first, origin, {
        'X-Forwarded-For': '192.0.2.1', 'X-Real-IP': '192.0.2.2',
        'X-SchollyGo-Client-IP': '192.0.2.3', Forwarded: 'for=192.0.2.4'
    });
    assert.equal(calls[0].init.headers['X-Forwarded-For'], '127.0.0.1');
    assert.equal(calls[0].init.headers.Forwarded, undefined);
});

test('private ingress forwards only one valid address on authentication requests', async t => {
    const { call, calls } = await setup(t, undefined, true);
    for (const [path, ip] of [['login', '192.0.2.5'], ['signup', '2001:db8::5'], ['verify-recovery', '192.0.2.6']]) {
        const result = await call(path, '', first, origin, {
            'X-SchollyGo-Client-IP': ip, 'X-Forwarded-For': '192.0.2.1', 'X-Real-IP': '192.0.2.2'
        });
        assert.equal(result.status, 200);
        assert.equal(calls.at(-1).init.headers['X-Forwarded-For'], ip);
    }
    for (const ip of ['', 'invalid', '192.0.2.1, 192.0.2.2', 'fe80::1%eth0']) {
        const result = await call('login', '', first, origin, ip ? { 'X-SchollyGo-Client-IP': ip } : {});
        assert.equal(result.status, 400);
    }
    assert.equal(calls.length, 3);
});
