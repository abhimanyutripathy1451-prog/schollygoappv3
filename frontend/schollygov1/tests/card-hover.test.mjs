import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

// Run after npm run build. All student responses are local fixtures.
test('hover highlights only the pointed subject, chapter or topic', async t => {
    const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
    t.after(() => server.httpServer.close());
    const browser = await chromium.launch(process.env.CHROME_BIN
        ? { executablePath: process.env.CHROME_BIN } : { channel: 'chrome' });
    t.after(() => browser.close());
    const page = await browser.newPage({ serviceWorkers: 'block', viewport: { width: 1366, height: 900 } });
    page.setDefaultTimeout(5000);
    const subjects = ['English', 'Maths'].map(name => ({ name, code: name, subject_code: name }));
    const chapters = ['Sentences', 'Punctuation'].map((title, id) => ({
        id, title, code: 'CH' + id, subject_code: 'English', attempts: 1
    }));
    const topics = ['Verbs', 'Nouns'].map(title => ({ title, code: title, practice_capability: { can_start: true } }));
    const fixtures = {
        'auth/me': { username: 'hover_fixture', curriculum_code: 'TEST' },
        dashboard: { subjects: [...subjects, { code: 'ART', name: 'Art', has_questions: false }] },
        'subjects/English/chapters': { subject: subjects[0], chapters: [
            ...chapters.map(ch => ({ ...ch, chapter_quiz: { can_start: false, question_count: 5 } })),
            { code: 'CH2', title: 'Poetry', chapter_quiz: { question_count: 0 } }
        ] },
        'chapters/CH0/topics': { chapter: chapters[0], topics: [
            ...topics, { code: 'T3', title: 'Adverbs', question_count: 0, practice_capability: { can_start: true } }
        ] },
        'curriculum/subjects': subjects,
        'curriculum/subjects/English/chapters': chapters
    };
    await page.route('**/api/v2/**', route => {
        const key = new URL(route.request().url()).pathname.slice('/api/v2/'.length);
        return route.fulfill({ json: fixtures[key] ?? [] });
    });
    await page.goto('http://127.0.0.1:' + server.httpServer.address().port);
    await page.addStyleTag({ content: '* { transition: none !important }' });

    async function checkPair(first, second) {
        await page.mouse.move(0, 0);
        const headings = [first, second].map(name => page.getByRole('heading', { level: 4, name, exact: true }));
        const color = heading => heading.evaluate(el => getComputedStyle(el).color);
        await headings[1].waitFor();
        const resting = await Promise.all(headings.map(color));
        for (const i of [1, 0]) {
            await headings[i].hover();
            assert.notEqual(await color(headings[i]), resting[i], 'Missing highlight on ' + [first, second][i]);
            assert.equal(await color(headings[1-i]), resting[1-i], 'Hover leaked to ' + [first, second][1-i]);
        }
        return headings[0];
    }
    async function checkLocked(title) {
        const card = page.getByRole('button', { name: new RegExp(title + '.*No questions available yet') });
        await card.waitFor();
        assert.equal(await card.isDisabled(), true);
        assert.equal(await card.getAttribute('tabindex'), '-1');
        assert.equal(await card.locator('svg.lucide-lock').count(), 1);
        await card.hover();
        assert.equal(await card.evaluate(el => getComputedStyle(el).cursor), 'not-allowed');
        await card.dispatchEvent('click');
        for (const key of ['Enter', ' ']) await card.dispatchEvent('keydown', { key });
        assert.ok(await card.isVisible());
    }
    await checkLocked('Art');
    await (await checkPair('English', 'Maths')).click();
    await checkLocked('Poetry');
    await (await checkPair('Sentences', 'Punctuation')).click();
    await checkLocked('Adverbs');
    await checkPair('Verbs', 'Nouns');
    await page.getByRole('button', { name: 'Progress', exact: true }).filter({ visible: true }).first().click();
    await checkPair('Sentences', 'Punctuation');
});
