import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { createSessionProxy } from '../session/proxy.mjs';

test('a waiting worker respects active workflows and updates once without changing the session', async t => {
    const sw = await readFile('dist/sw.js', 'utf8');
    let revision = 1;
    let origin;
    let logins = 0;
    const student = { id: 'fixture-id', username: 'update_student', full_name: 'Update Student' };
    const subject = { code: 'EN', name: 'Fixture English' };
    const chapter = { code: 'CH1', title: 'Word Order', module_name: 'Unit One' };
    const proxy = createSessionProxy({
        database: ':memory:', origin: () => origin,
        async upstream({ pathname }) {
            if (pathname.endsWith('/login')) {
                logins++;
                return Response.json({ ...student, access_token: 'fixture', token_type: 'bearer', expires_in: 1296000 });
            }
            if (pathname.endsWith('/curriculums')) return Response.json([]);
            if (pathname.endsWith('/dashboard')) return Response.json({ subjects: [subject] });
            if (pathname.endsWith('/chapters')) return Response.json({ subject, chapters: [chapter] });
            if (pathname.endsWith('/topics')) return Response.json({ chapter, topics: [
                { code: 'T1', title: 'Complete Sentences', practice_capability: { can_start: true } }
            ] });
            if (pathname.endsWith('/sessions')) return Response.json({ session_id: 'sample', question: {
                issued_question_id: 1, sequence_order: 1, question_text: 'Quiz in progress', question_type: 'mcq',
                options: [{ id: '1', text: 'Sample answer' }]
            } });
            if (pathname.endsWith('/discard')) return Response.json({ status: 'discarded' });
            if (pathname.endsWith('/regenerate')) return Response.json({ recovery_code: 'sample-recovery' });
            return Response.json(student);
        }
    });
    t.after(proxy.close);
    const server = await preview({
        configFile: false, preview: { host: '127.0.0.1', port: 0 },
        plugins: [{
            name: 'versioned-worker',
            configurePreviewServer(server) {
                server.middlewares.use((req, res, next) => {
                    if (req.url === '/sw.js') {
                        res.setHeader('Content-Type', 'application/javascript');
                        res.setHeader('Cache-Control', 'no-cache');
                        return res.end(sw + '\n// fixture build ' + revision);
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
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const button = name => page.getByRole('button', { name, exact: true }).last();
    const prompt = page.locator('aside[aria-label="App update"]');
    const idleWithoutPrompt = async () => {
        // Wait beyond the three-second idle threshold to test suppression.
        await page.waitForTimeout(3600);
        assert.equal(await prompt.count(), 0);
    };
    let loads = 0;
    page.on('load', () => loads++);
    await page.goto(origin);
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await page.locator('#loginUsername').waitFor();
    await idleWithoutPrompt();
    await page.getByText('Sign Up', { exact: true }).click();
    await page.getByPlaceholder('Choose a cool gamertag').waitFor();
    revision++;
    await page.evaluate(async () => (await navigator.serviceWorker.ready).update().then(() => true));
    await page.waitForFunction(async () => !!(await navigator.serviceWorker.ready).waiting);
    await idleWithoutPrompt();
    await page.getByText('Log In', { exact: true }).click();
    await button('Later').click();
    await idleWithoutPrompt();
    await page.focus('#loginUsername');
    await page.fill('#loginUsername', student.username);
    await page.focus('#loginPin');
    await page.fill('#loginPin', '093826');
    await button('Sign In').click();
    await page.getByText(subject.name).first().waitFor();
    const cookie = (await context.cookies()).find(c => c.name === '__Host-schollygo_session');
    assert.ok(cookie?.httpOnly);
    // Reopening the page after Later must detect an already waiting worker.
    await page.reload();
    await page.getByText(subject.name).first().waitFor();
    await button('Profile').click();
    await button('Edit Profile').click();
    await page.getByPlaceholder('Your full name').fill('Keep this draft');

    await idleWithoutPrompt();
    assert.equal(await page.getByPlaceholder('Your full name').inputValue(), 'Keep this draft');
    await button('Cancel').click();
    await prompt.waitFor();
    await button('CONTINUE').click();
    await page.getByPlaceholder('Mobile number').waitFor();
    assert.equal(await page.getByPlaceholder('Mobile number').isEditable(), false);
    await button('CONTINUE').click();
    await button('Generate New Recovery Code').click();
    await page.fill('#securityCurrentPin', '093826');
    await page.locator('dialog button[type="submit"]').click();
    await page.getByText('sample-recovery').waitFor();
    await idleWithoutPrompt();
    await page.locator('dialog input[type="checkbox"]').check();
    await button('Back to Profile').click();
    await button('Basecamp').click();
    await page.getByText(subject.name).first().click();
    await page.getByText(chapter.title).first().click();
    await page.getByText('Complete Sentences').first().click();
    await page.getByText('Quiz in progress').waitFor();
    await idleWithoutPrompt();
    assert.equal(loads, 2);
    await button('Leave quiz').click();
    await button('Discard quiz').click();
    // Activation is shared across tabs. Only the tab that accepts should reload.
    const other = await context.newPage();
    await other.goto(origin);
    await other.getByRole('button', { name: 'Profile', exact: true }).last().click();
    await other.getByRole('button', { name: 'Edit Profile' }).click();
    const otherDraft = other.getByPlaceholder('Your full name');
    await otherDraft.fill('Draft in another tab');
    await page.bringToFront();
    await button('Update Now').waitFor();
    assert.equal(await page.evaluate(async () => !!(await navigator.serviceWorker.ready).waiting), true);
    await Promise.all([page.waitForEvent('load'), button('Update Now').click()]);
    await page.getByText(subject.name).first().waitFor();
    assert.equal(loads, 3);
    assert.equal(logins, 1);
    assert.equal(await otherDraft.inputValue(), 'Draft in another tab');
    assert.equal(await other.locator('aside[aria-label="App update"]').count(), 0);
    assert.equal(await page.evaluate(async () => !!(await navigator.serviceWorker.ready).waiting), false);
    const after = (await context.cookies()).find(c => c.name === cookie.name);
    assert.ok(after?.value === cookie.value && after.expires === cookie.expires, 'Cookie or absolute expiry changed');
    await idleWithoutPrompt();
});
