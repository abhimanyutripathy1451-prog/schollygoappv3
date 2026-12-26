import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

test('academic content stays inert and fits question cards', async t => {
    const server = await createServer({server:{host:'127.0.0.1', port:0, hmr:false},
        plugins:[{name:'academic-fixture', configureServer(vite) {
            vite.middlewares.use('/__academic', async (_,res) => {
                res.setHeader('Content-Type','text/html');
                res.end(await vite.transformIndexHtml('/__academic',
                    '<!doctype html><meta charset="utf-8"><div id="fixture"></div><script type="module" src="/tests/academic.browser.tsx"></script>'));
            });
        }}]});
    t.after(() => server.close());
    await server.listen();
    const browser = await chromium.launch(process.env.CHROME_BIN ?
        {executablePath:process.env.CHROME_BIN} : {channel:'chrome'});
    t.after(() => browser.close());
    const page = await browser.newPage();
    page.setDefaultTimeout(10000);
    const unexpected = [];
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.hostname !== '127.0.0.1' || url.pathname === '/bad') {
            unexpected.push(url.href);
            return route.abort();
        }
        if (url.pathname.endsWith('/chart.png')) return route.fulfill({contentType:'image/png',
            body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')});
        if (url.pathname.endsWith('/missing.png')) return route.fulfill({status:404});
        return route.continue();
    });
    await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/__academic');
    await page.getByText(/Image unavailable.*Missing chart/).waitFor();
    await page.getByAltText('Sales chart').waitFor();
    assert.deepEqual(unexpected, []);
    assert.equal(await page.locator('main a,main iframe,main script,button :is(button,input,a)').count(),0);
    assert.equal(await page.evaluate(()=>!!window.bad), false);
    assert.ok((await page.locator('main').innerText()).includes('C++ i++ + j++ ++literal++ x++'));
    assert.equal(await page.locator('u').textContent(),'subtract');
    assert.equal(await page.locator('pre code').first().textContent(),'    print("<html>")');
    assert.match(await page.locator('main').innerText(),/\$5 and \$10 or \$25/);
    assert.equal(await page.locator('math').count(),5);
    assert.equal(await page.locator('td').nth(1).evaluate(el=>getComputedStyle(el).textAlign),'right');
    for (const button of await page.locator('button').all()) {
        await button.press('Space');
        assert.equal(await button.getAttribute('aria-pressed'),'true');
    }
    await page.evaluate(()=>document.fonts.ready);
    for (const width of [360,1280]) for (const light of [false,true]) {
        await page.setViewportSize({ width, height:840 });
        await page.evaluate(value=>document.documentElement.classList.toggle('light',value),light);
        await page.evaluate(()=>window.scrollTo(0,0));
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
        for (const selector of ['pre:last-child','.academic-display',...(width===360?['.academic-scroll:has(table)']:[])])
            assert.ok(await page.locator(selector).last().evaluate(el=>el.scrollWidth>el.clientWidth),selector);
        if (process.env.ACADEMIC_SCREENSHOTS)
            await page.screenshot({path:process.env.ACADEMIC_SCREENSHOTS+'/'+width+'-'+light+'.png'});
    }
});
