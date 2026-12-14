import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { createSessionProxy } from '../session/proxy.mjs';

// Run after vite build. Only the upstream API is simulated.
test('installed PWA caches only static assets and never replays private requests', async t => {
    let origin;
    const calls = [];
    const requests = [];
    let confirmLogout = false;
    const username = 'offline_fixture_student';
    const pin = '094857';
    const code = 'fixture-recovery-ZX829';
    const avatar = 'https://api.dicebear.com/9.x/personas/svg?seed=Fixture';
    const student = { username, avatar_url: avatar, full_name: 'Synthetic Student ZX829', id: 'synthetic-id-ZX829' };
    const proxy = createSessionProxy({
        database: ':memory:', origin: () => origin,
        async upstream(url, init) {
            requests.push(url.pathname);
            if (init.method !== 'GET') calls.push(url.pathname);
            if (url.pathname.endsWith('/logout')) return confirmLogout
                ? new Response(null, { status: 204 }) : Response.json({}, { status: 503 });
            if (url.pathname.endsWith('/signup')) return Response.json({
                username, recovery_code: code, access_token: 'private-token-ZX829',
                token_type: 'bearer', expires_in: 1296000
            });
            if (url.pathname.endsWith('/dashboard')) return Response.json({ subjects: [] });
            return Response.json(student);
        }
    });
    t.after(proxy.close);
    let disconnected = false;
    const config = await readFile('nginx.conf', 'utf8');
    const headers = Object.fromEntries([...config.matchAll(/add_header ([\w-]+) "([^"]+)" always;/g)]
        .map(([, name, value]) => [name, value]));
    const policy = Object.keys(headers).find(key => key.startsWith('Content-Security-Policy'));
    assert.ok(policy);
    assert.equal(headers['X-Frame-Options'], 'DENY');
    assert.equal(headers['Referrer-Policy'], 'no-referrer');
    assert.equal(headers['Strict-Transport-Security'], 'max-age=31536000');
    const server = await preview({
        configFile: false, preview: { host: '127.0.0.1', port: 0, headers },
        plugins: [{
            name: 'offline-test',
            configurePreviewServer(server) {
                server.middlewares.use((req, res, next) => {
                    if (disconnected) return req.socket.destroy();
                    if (req.url === '/seed') {
                        res.setHeader('Content-Type', 'text/html');
                        return res.end('<title>Install test</title>');
                    }
                    if (req.url.startsWith('/api/')) return proxy.handler(req, res);
                    next();
                });
            }
        }]
    });
    t.after(() => server.httpServer.close());
    origin = 'http://127.0.0.1:' + server.httpServer.address().port;
    const browser = await chromium.launch(process.env.CHROME_BIN
        ? { executablePath: process.env.CHROME_BIN } : { channel: 'chrome' });
    t.after(() => browser.close());
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await context.route(avatar, route => route.fulfill({
        contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"/>'
    }));
    const violations = [];
    const page = await context.newPage();
    await page.exposeFunction('recordDirective', directive => violations.push(directive));
    await page.addInitScript(() => document.addEventListener('securitypolicyviolation', event => {
        window.recordDirective(event.effectiveDirective);
    }));
    page.setDefaultTimeout(10000);
    await page.goto(origin + '/seed');
    await page.evaluate(async () => {
        const old = await caches.open('workbox-precache-v1-' + location.origin + '/');
        await old.put('/old-app.js', new Response('old'));
        const current = await caches.open('workbox-precache-v2-' + location.origin + '/');
        await current.put('/api/v2/auth/profile', new Response('obsolete'));
        await current.put('/assets/old.js', new Response('obsolete'));
    });
    const shell = await page.goto(origin);
    assert.equal(shell.headers()[policy.toLowerCase()], headers[policy]);
    await page.locator('#loginUsername').waitFor();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    const privateResponses = await page.evaluate(async ({ username, pin }) => {
        const results = [];
        for (const [path, body] of [['signup', { username, pin, pin_confirmation: pin }], ['me'], ['profile']]) {
            const res = await fetch('/api/v2/auth/' + path, body ? {
                method: 'POST', headers: { 'X-SchollyGo-Request': '1', 'Content-Type': 'application/json' }, body: JSON.stringify(body)
            } : {});
            results.push([res.status, res.headers.get('cache-control'), await res.json()]);
        }
        return results;
    }, { username, pin });
    for (const [status, policy] of privateResponses) {
        assert.equal(status, 200);
        assert.match(policy, /no-store/);
    }
    assert.equal(privateResponses[0][2].recovery_code, code);
    assert.deepEqual(privateResponses[2][2], student);
    await page.reload();
    await page.getByText('Basecamp', { exact: true }).last().waitFor();
    const apiPage = await context.newPage();
    const profile = await apiPage.goto(origin + '/api/v2/auth/profile');
    assert.match(profile.headers()['content-type'], /application\/json/);
    await apiPage.close();

    async function inspectStorage() {
        const found = await page.evaluate(async secrets => {
            const paths = [];
            const names = await caches.keys();
            for (const name of names) {
                const cache = await caches.open(name);
                for (const request of await cache.keys()) {
                    const response = await cache.match(request);
                    const content = request.url + JSON.stringify([...response.headers]) + await response.text();
                    if (secrets.some(secret => content.includes(secret))) throw new Error('Private data in cache');
                    paths.push(new URL(request.url).pathname);
                }
            }
            const registration = await navigator.serviceWorker.ready;
            const storage = JSON.stringify({ ...localStorage, ...sessionStorage });
            return {
                names, paths, leaked: secrets.some(secret => storage.includes(secret)),
                databases: (await indexedDB.databases()).map(db => db.name),
                tags: await registration.sync.getTags()
            };
        }, [...Object.values(student), pin, code, 'private-token-ZX829']);
        assert.equal(found.leaked, false);
        assert.deepEqual(found.databases, []);
        assert.deepEqual(found.tags, []);
        assert.equal(found.names.length, 1);
        const assets = (await readdir('dist/assets')).filter(file => /\.(js|css|woff2)$/.test(file));
        assert.deepEqual(found.paths.sort(), [
            '/index.html', '/manifest.webmanifest', '/registerSW.js', '/favicon.svg',
            '/logo-192.png', '/logo-512.png', ...assets.map(file => '/assets/' + file)
        ].sort());
    }
    await inspectStorage();
    const before = [...calls];
    await page.getByRole('button', { name: 'Profile', exact: true }).last().click();
    await page.locator('img[src^="https://api.dicebear.com/"]').first().evaluate(img => img.decode());
    await page.getByRole('button', { name: 'Edit Profile' }).click();
    const nameField = page.getByPlaceholder('Your full name');
    await nameField.fill('Unsaved edit');
    disconnected = true;
    await context.setOffline(true);
    await page.evaluate(() => {
        const now = Date.now;
        Date.now = () => now() - 300000;
        window.dispatchEvent(new Event('pagehide'));
        Date.now = now;
        window.dispatchEvent(new Event('pageshow'));
    });
    const lock = page.getByRole('dialog');
    await lock.getByRole('button', { name: 'Retry' }).waitFor();
    await page.keyboard.press('Escape');
    assert.ok(await lock.isVisible());
    await nameField.evaluate(field => field.focus());
    assert.equal(await nameField.evaluate(field => field === document.activeElement), false);
    disconnected = false;
    await context.setOffline(false);
    await lock.waitFor({ state: 'hidden' });
    assert.equal(await nameField.inputValue(), 'Unsaved edit');
    disconnected = true;
    await context.setOffline(true);
    await page.goto(origin + '/offline-shell');
    await page.getByRole('heading', { name: 'You’re offline' }).waitFor();
    await page.getByRole('button', { name: 'Retry' }).waitFor();
    const offline = await page.evaluate(async ({ username, code, pin }) => {
        const fonts = await Promise.all(['Inter Variable', 'JetBrains Mono Variable', 'Phosphor-Fill']
            .map(name => document.fonts.load('16px "' + name + '"')));
        const blocked = [];
        for (const [method, path, body] of [
            ['GET', 'profile'], ['PATCH', 'profile', { current_pin: pin }],
            ['POST', 'reset-pin', { username, recovery_code: code, new_pin: pin }]
        ]) {
            try {
                await fetch('/api/v2/auth/' + path, {
                    method, headers: { 'X-SchollyGo-Request': '1', 'Content-Type': 'application/json' }, body: JSON.stringify(body)
                });
                blocked.push(false);
            } catch { blocked.push(true); }
        }
        return { fonts: fonts.every(list => list.length > 0), blocked };
    }, { username, code, pin });
    assert.deepEqual(offline, { fonts: true, blocked: [true, true, true] });
    const offlineApi = await context.newPage();
    await assert.rejects(offlineApi.goto(origin + '/api/v2/auth/profile'), /ERR_/);
    await offlineApi.close();
    await inspectStorage();
    disconnected = false;
    await context.setOffline(false);
    // Reconnection should retry session validation without a manual click.
    await page.getByText('Basecamp', { exact: true }).last().waitFor();
    await inspectStorage();
    assert.deepEqual(calls, before);

    // Disconnect while editing. A restart must not reveal the form or restore the old cookie.
    await page.getByRole('button', { name: 'Profile', exact: true }).last().click();
    await page.getByRole('button', { name: 'Edit Profile' }).click();
    await nameField.fill('Previous student draft');
    const count = requests.length;
    const priorKeys = await page.evaluate(() => Object.keys(localStorage));
    disconnected = true;
    await context.setOffline(true);
    await lock.getByRole('button', { name: 'Sign Out' }).click();
    const pending = page.getByRole('heading', { name: 'Server sign-out pending' });
    await pending.waitFor();
    assert.equal(await nameField.count(), 0);
    assert.equal(await page.locator('#loginUsername').count(), 0);
    assert.deepEqual(await page.evaluate(keys => Object.keys(localStorage).filter(key => !keys.includes(key)), priorKeys),
        ['schollygo_logout_pending']);
    await page.reload();
    await pending.waitFor();
    assert.equal(await page.locator('#loginUsername').count(), 0);
    assert.equal(requests.length, count);
    await inspectStorage();
    disconnected = false;
    await context.setOffline(false);
    await page.getByText(/server has not confirmed sign-out/).waitFor();
    assert.deepEqual(requests.slice(count), ['/api/v2/auth/logout']);
    assert.equal(await page.evaluate(() => localStorage.getItem('schollygo_logout_pending')), '1');
    assert.equal(await page.locator('#loginUsername').count(), 0);
    confirmLogout = true;
    await page.getByRole('button', { name: 'Retry' }).click();
    await page.locator('#loginUsername').waitFor();
    assert.deepEqual(requests.slice(count), ['/api/v2/auth/logout', '/api/v2/auth/logout']);
    assert.equal(await page.evaluate(() => localStorage.getItem('schollygo_logout_pending')), null);
    assert.equal((await context.cookies()).length, 0);
    assert.deepEqual(violations, []);
    // Ensure the browser actually processed this policy, including the reporting channel.
    const ran = await page.evaluate(async () => {
        const reported = new Promise(resolve =>
            document.addEventListener('securitypolicyviolation', () => resolve(true), { once: true }));
        const script = document.createElement('script');
        script.textContent = 'window.inlineCanary = true';
        document.head.append(script);
        await Promise.race([reported, new Promise(resolve => setTimeout(resolve, 1500))]);
        return !!window.inlineCanary;
    });
    assert.equal(ran, policy.endsWith('Report-Only'));
    await page.evaluate(() => window.recordDirective('done'));
    assert.deepEqual(violations, ['script-src-elem', 'done']);
    await inspectStorage();
});
