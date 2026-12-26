import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { test } from 'node:test';
import { createServer } from 'vite';

// Run from the frontend root with node --test tests/auth-components.test.mjs.
const chrome = process.env.CHROME_BIN || [
    process.env.ProgramFiles && join(process.env.ProgramFiles, 'Google/Chrome/Application/chrome.exe'),
    process.env['ProgramFiles(x86)'] && join(process.env['ProgramFiles(x86)'], 'Microsoft/Edge/Application/msedge.exe'),
    '/usr/bin/chromium', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].find(path => path && existsSync(path));

test('shared authentication components in Chromium', async context => {
    assert.ok(chrome, 'Set CHROME_BIN to an installed Chromium browser.');
    process.env.TEST_MODE = 'true';
    const tempRoot = await realpath(tmpdir());
    const tempPrefix = 'schollygo-auth-tests-';
    const temp = await mkdtemp(join(tempRoot, tempPrefix));
    context.after(async () => {
        const target = await realpath(temp);
        assert.ok(dirname(target) === tempRoot && basename(target).startsWith(tempPrefix));
        await rm(target, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 });
    });
    const server = await createServer({
        root: fileURLToPath(new URL('../', import.meta.url)),
        cacheDir: join(temp, 'vite-cache'),
        server: { host: '127.0.0.1', port: 0, hmr: false, watch: { ignored: ['**/schollygo-auth-tests-*/**'] } },
        plugins: [{
            name: 'auth-component-test-page',
            configureServer(server) {
                server.middlewares.use('/__auth-tests', async (_req, res, next) => {
                    const markup = '<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="fixture"></div><script type="module" src="/tests/auth-components.browser.tsx"></script></body></html>';
                    try {
                        const html = await server.transformIndexHtml('/__auth-tests', markup);
                        res.setHeader('Content-Type', 'text/html');
                        res.end(html);
                    } catch (error) {
                        next(error);
                    }
                });
            }
        }]
    });
    context.after(() => server.close());
    await server.listen();
    const { port } = server.httpServer.address();
    for (const [device, width, height] of [['short-phone', 360, 440], ['mobile', 390, 800], ['tablet', 768, 1024], ['desktop', 1280, 900]]) {
        await context.test(device, async viewport => {
            const { stdout, stderr } = await promisify(execFile)(chrome, [
                '--headless', '--force-prefers-reduced-motion', '--disable-gpu', '--disable-software-rasterizer', '--disable-background-networking', '--no-first-run',
                `--window-size=${width},${height}`, '--virtual-time-budget=25000', '--dump-dom',
                `--user-data-dir=${join(temp, device)}`, `http://127.0.0.1:${port}/__auth-tests?width=${width}`
            ], { timeout: 35000, windowsHide: true });
            const result = stdout.match(/data-test-results="([^"]+)"/)?.[1];
            assert.ok(result, `Browser tests did not finish. ${stderr.slice(-1500)}`);
            const cases = JSON.parse(decodeURIComponent(result));
            for (const entry of cases) {
                await viewport.test(entry.name, () => assert.equal(entry.error, undefined, entry.error));
            }
        });
    }
});
