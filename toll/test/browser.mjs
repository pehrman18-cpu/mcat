// Real-browser check (Chromium via Playwright): node toll/test/browser.mjs [screenshot folder]
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import {createRequire} from 'node:module'; import assert from 'node:assert/strict';
import {packs} from './load.mjs';
const {chromium, devices} = createRequire(import.meta.url)('playwright'), root = path.resolve(import.meta.dirname, '../..'), shots = process.argv[2];
const type = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png'};
const srv = http.createServer((q, r) => { let f = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (f.endsWith('/') || (fs.existsSync(f) && fs.statSync(f).isDirectory())) f = path.join(f, 'index.html');
  if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end(); r.writeHead(200, {'content-type': type[path.extname(f)] || 'text/plain'}).end(fs.readFileSync(f)); });
await new Promise(ok => srv.listen(0, '127.0.0.1', ok)); const url = `http://127.0.0.1:${srv.address().port}/toll/`;
const b = await chromium.launch(), ctx = await b.newContext({...devices['iPhone 15 Pro'], defaultBrowserType: undefined, colorScheme: 'light'}), errors = [];
const watch = p => { p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text())); return p; };
const Q = new Map(packs[0].questions.map(q => [q.q, q])), shot = (p, n, full = true) => shots && p.screenshot({path: path.join(shots, n + '.png'), fullPage: full});
const pick = async (p, ok) => { const q = Q.get(await p.locator('legend').innerText()), want = ok ? q.c[q.a] : q.c[(q.a + 1) % 4]; await p.locator('.opt', {has: p.getByText(want, {exact: true})}).click(); return q; };
const mins = p => p.locator('.time').innerText().then(parseFloat);
try {
  const p = watch(await ctx.newPage()); await p.goto(url); assert.equal(await mins(p), 0); await shot(p, 'home-empty');
  await p.getByRole('button', {name: 'Answer a question'}).click(); const stem = await p.locator('legend').innerText();
  assert.ok(await p.getByRole('button', {name: 'Submit answer'}).isDisabled()); await shot(p, 'question');
  await p.reload(); await p.getByRole('button', {name: 'Continue question'}).click(); assert.equal(await p.locator('legend').innerText(), stem, 'same question after reload');
  const p2 = watch(await ctx.newPage()); await p2.goto(url); await p2.getByRole('button', {name: 'Continue question'}).click(); assert.equal(await p2.locator('legend').innerText(), stem);
  await pick(p, true); await p.locator('#go').dblclick(); await p.getByRole('heading', {name: 'Correct', exact: true}).waitFor(); assert.match(await p.locator('.result').innerText(), /\+5 min/); await shot(p, 'correct');
  await pick(p2, true); await p2.locator('#go').click(); await p2.waitForFunction(s => document.querySelector('legend')?.innerText !== s, stem); assert.match(await p2.locator('.bar').innerText(), /^Done\s+5 min/, 'second tab earns nothing extra'); await p2.close();
  await p.getByRole('button', {name: 'Add note'}).click(); await p.getByLabel('Your note').fill('<img src=x onerror=alert(1)>'); await p.getByRole('button', {name: 'Save note'}).click(); await p.getByRole('button', {name: 'Edit note'}).waitFor();
  await p.getByRole('button', {name: 'Next question'}).click(); await pick(p, false); await p.locator('#go').click(); await p.getByRole('heading', {name: 'Not quite'}).waitFor(); await shot(p, 'wrong');
  assert.equal(await p.locator('.opt small').count(), 4); assert.equal(await p.locator('.opt.good').count(), 1);
  await p.getByRole('button', {name: 'Done'}).click(); await p.reload(); assert.equal(await mins(p), 5); assert.match(await p.locator('dl').innerText(), /50%/); await shot(p, 'home');
  await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForFunction(async () => (await caches.keys()).some(k => k.startsWith('toll-'))); await p.reload(); await ctx.setOffline(true);
  await p.goto(url + '?app=reddit'); await p.locator('legend').waitFor(); assert.match(await p.locator('main').innerText(), /earn time for Reddit/);
  await pick(p, false); await p.locator('#go').click(); await p.getByRole('button', {name: 'Next question'}).click(); await p.getByText('Next question in').waitFor(); await p.locator('legend').waitFor({timeout: 20000});
  let cars = false; for (let i = 0; i < 40 && !cars; i++) { cars = await p.locator('article.passage').count() > 0; if (cars) { await p.emulateMedia({colorScheme: 'dark'}); await shot(p, 'passage-dark'); break; } await pick(p, true); await p.locator('#go').click(); await p.getByRole('button', {name: 'Next question'}).click(); await p.locator('legend').waitFor(); }
  assert.ok(cars, 'a CARS passage appeared');
  for (const w of [320, 430]) { await p.setViewportSize({width: w, height: 700}); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `no sideways scroll at ${w}`); }
  await p.getByRole('button', {name: 'Done'}).click(); assert.ok(await mins(p) <= 30, 'balance limit holds'); assert.deepEqual(errors, []); console.log('browser checks passed');
} finally { await b.close(); srv.close(); }
