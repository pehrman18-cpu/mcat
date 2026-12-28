// Real-browser check (Chromium via Playwright): node toll/test/browser.mjs [screenshot folder]
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import {createRequire} from 'node:module'; import assert from 'node:assert/strict';
import {packs} from './load.mjs';
const {chromium, devices} = createRequire(import.meta.url)('playwright'), root = path.resolve(import.meta.dirname, '../..'), shots = process.argv[2];
const type = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png'};
const srv = http.createServer((q, r) => { let f = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (f.endsWith('/') || (fs.existsSync(f) && fs.statSync(f).isDirectory())) f = path.join(f, 'index.html');
  if (!f.startsWith(root) || !fs.existsSync(f)) return r.writeHead(404).end(); r.writeHead(200, {'content-type': type[path.extname(f)] || 'text/plain'}).end(fs.readFileSync(f)); });
await new Promise(ok => srv.listen(0, '127.0.0.1', ok)); const url = `http://127.0.0.1:${srv.address().port}/toll/`;
const b = await chromium.launch(), ctx = await b.newContext({...devices['iPhone 15 Pro'], defaultBrowserType: undefined, reducedMotion: 'reduce'}), errors = [];
const watch = p => { p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text())); return p; };
const Q = new Map(packs.flatMap(k => k.questions).map(q => [q.q, q])), shot = (p, n, full = true) => shots && p.screenshot({path: path.join(shots, n + '.png'), fullPage: full});
const pick = async (p, ok) => { const q = Q.get(await p.locator('legend.stem').innerText()), want = ok ? q.c[q.a] : q.c[(q.a + 1) % 4]; await p.locator('.opt', {has: p.getByText(want, {exact: true})}).click(); return q; };
const mins = p => p.locator('.time').innerText().then(parseFloat);
try {
  const p = watch(await ctx.newPage()); await p.goto(url); assert.equal(await mins(p), 0); await shot(p, 'home-empty');
  await p.getByRole('button', {name: 'Answer a question'}).click(); const stem = await p.locator('legend.stem').innerText();
  assert.ok(await p.getByRole('button', {name: 'Submit answer'}).isDisabled()); await shot(p, 'question');
  await p.reload(); await p.getByRole('button', {name: 'Continue question'}).click(); assert.equal(await p.locator('legend.stem').innerText(), stem, 'same question after reload');
  const p2 = watch(await ctx.newPage()); await p2.goto(url); await p2.getByRole('button', {name: 'Continue question'}).click(); assert.equal(await p2.locator('legend.stem').innerText(), stem);
  await pick(p, true); await p.locator('#go').dblclick(); await p.getByRole('heading', {name: 'Correct', exact: true}).waitFor(); assert.match(await p.locator('.result').innerText(), /\+5 min/); await shot(p, 'correct');
  await pick(p2, true); await p2.locator('#go').click(); await p2.waitForFunction(s => document.querySelector('legend.stem')?.innerText !== s, stem); assert.match(await p2.locator('.bar').innerText(), /^Done\s+5 min/, 'second tab earns nothing extra'); await p2.close();
  await p.getByRole('button', {name: 'Add note'}).click(); await p.getByLabel('Your note').fill('<img src=x onerror=alert(1)>'); await p.getByRole('button', {name: 'Save note'}).click(); await p.getByRole('button', {name: 'Edit note'}).waitFor();
  await p.getByRole('button', {name: 'Next question'}).click(); await pick(p, false); await p.locator('#go').click(); await p.getByRole('heading', {name: 'Not quite'}).waitFor(); await shot(p, 'wrong');
  assert.ok(await p.locator('.opt small').count() >= 3); assert.equal(await p.locator('.opt.good').count(), 1);
  await p.getByRole('button', {name: 'Done'}).click(); await p.reload(); assert.equal(await mins(p), 5); assert.match(await p.locator('dl').innerText(), /50%/); await shot(p, 'home');
  // spend: the link carries the closing time; coming back shows the app as open; locking returns the time
  const sent = async () => { await p.waitForFunction(() => document.documentElement.dataset.link); return p.evaluate(() => { const d = document.documentElement.dataset, m = JSON.parse(new URL(d.link).searchParams.get('text')); delete d.link; return m; }); };
  await p.goto(url + '?app=instagram'); await p.getByRole('heading', {name: 'Open Instagram'}).waitFor(); await shot(p, 'unlock');
  await p.getByRole('button', {name: '5 min', exact: true}).click(); await p.getByRole('heading', {name: /Instagram is open until/}).waitFor();
  let m = await sent(); assert.equal(m.min, 5); assert.equal(m.open, 'instagram://'); assert.match(m.state.instagram, /^\d{14}$/); await shot(p, 'open');
  await p.goto(url + '?app=instagram'); await p.getByRole('heading', {name: /is open until/}).waitFor(); assert.match(await p.locator('.bar').innerText(), /0 min/);
  await p.getByRole('button', {name: 'Lock now'}).click(); await p.getByRole('heading', {name: 'Open Instagram'}).waitFor(); assert.deepEqual(await sent(), {state: {}, min: 0, open: ''}); assert.match(await p.locator('.bar').innerText(), /4 min/);
  await p.getByRole('button', {name: 'Done'}).click(); await p.getByRole('button', {name: 'Set up Shortcuts'}).click(); await shot(p, 'setup'); assert.match(await p.locator('.setup').textContent(), /When the Snapchat app is opened[^]*"snapchat"/); assert.match(await p.locator('.setup').innerText(), /curl -fsSL \S+\/toll\/install\.sh \| bash/); await p.getByRole('button', {name: 'Run a 1-minute test'}).click(); assert.equal((await sent()).min, 1); await p.goto(url);
  await p.goto(url); await p.getByText('Streaming', {exact: true}).click(); assert.equal(await p.locator('details .apps li').count(), 8); await shot(p, 'streaming');
  await p.goto(url + '?app=netflix'); await p.getByRole('button', {name: /^\d min$/}).click(); assert.equal((await sent()).open, 'nflx://'); await p.getByRole('button', {name: 'Lock now'}).click(); await p.getByRole('heading', {name: 'Open Netflix'}).waitFor(); await sent();
  await p.goto(url + '?app=snapchat'); await p.getByRole('button', {name: '1 min', exact: true}).waitFor(); await shot(p, 'snapchat'); await p.getByRole('button', {name: '1 min', exact: true}).click(); m = await sent(); assert.equal(m.min, 1); assert.equal(m.open, 'snapchat://'); assert.ok(m.state.snapchat);
  await p.getByRole('button', {name: 'Lock now'}).click(); await p.getByRole('heading', {name: 'Open Snapchat'}).waitFor(); await sent(); await p.goto(url);
  // passages: tables and figures draw, fit the screen, and stay on one passage; weak topics can be practised on their own
  const c2 = await b.newContext({...devices['iPhone 15 Pro'], defaultBrowserType: undefined}), k = watch(await c2.newPage()); await k.goto(url);
  const seed = list => k.evaluate(async list => { const s = await import('./store.js'); await s.append(list); }, list), T = Date.now() - 6e5;
  await seed([{id: 'sh1', k: 'show', t: T, q: 'alt-1', ord: [0, 1, 2, 3], m: 'practice'}]); await k.reload(); await k.getByRole('button', {name: 'Continue question'}).click();
  assert.match(await k.locator('.meta').innerText(), /Passage question 1 of 6/); assert.equal(await k.locator('.plot polyline').count(), 2); await shot(k, 'figure'); assert.ok(await k.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await pick(k, true); await k.locator('#go').click(); await k.getByRole('button', {name: 'Next question'}).click(); await k.getByText('Passage question 2 of 6').waitFor(); await pick(k, true); await k.locator('#go').click(); await k.getByRole('heading', {name: 'Correct', exact: true}).waitFor();
  for (const [q, n] of [['slm-1', 'bars'], ['cha-1', 'table'], ['bond-b', 'roman'], ['tr-1', 'cars']]) { await seed([{id: 'sh-' + q, k: 'show', t: Date.now(), q, ord: [0, 1, 2, 3], m: 'practice'}]); await k.reload(); await k.getByRole('button', {name: 'Continue question'}).click(); await k.locator('legend.stem').waitFor(); await shot(k, n);
    assert.ok(await k.evaluate(() => document.documentElement.scrollWidth <= innerWidth), q + ' is too wide'); await pick(k, true); await k.locator('#go').click(); await k.getByRole('heading', {name: 'Correct', exact: true}).waitFor(); }
  await seed(Array.from({length: 6}, (_, i) => ({id: 'w' + i, k: 'ans', t: T + i, q: 'h' + i, topic: 'cp.physics.magnetism', ok: false, sec: 40, m: 'practice'}))); await k.goto(url); await k.getByRole('button', {name: 'Practice weak topics'}).waitFor(); assert.match(await k.locator('main').innerText(), /Weakest topics\s+Magnetism/); await shot(k, 'weak');
  await k.getByRole('button', {name: 'Practice weak topics'}).click(); for (let i = 0; i < 2; i++) { assert.match(await k.locator('.meta').innerText(), /Magnetism\s+Standalone question/); await pick(k, true); await k.locator('#go').click(); await k.getByRole('button', {name: 'Next question'}).click(); await k.locator('legend.stem, h2').first().waitFor(); } await c2.close();
  await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForFunction(async () => (await caches.keys()).some(k => k.startsWith('toll-'))); await p.reload(); await ctx.setOffline(true);
  await p.goto(url + '?app=reddit'); await p.getByRole('button', {name: 'Answer a question'}).click(); await p.locator('legend.stem').waitFor(); assert.match(await p.locator('main').innerText(), /earn time for Reddit/);
  await pick(p, false); await p.locator('#go').click(); await p.getByRole('button', {name: 'Next question'}).click(); await p.getByText('Next question in').waitFor(); await p.locator('legend.stem').waitFor({timeout: 20000});
  let cars = false; for (let i = 0; i < 40 && !cars; i++) { cars = await p.locator('article.passage').count() > 0; if (cars) { await shot(p, 'passage'); break; } await pick(p, true); await p.locator('#go').click(); await p.getByRole('button', {name: 'Next question'}).click(); await p.locator('legend.stem').waitFor(); }
  assert.ok(cars, 'a CARS passage appeared');
  for (const w of [320, 430]) { await p.setViewportSize({width: w, height: 700}); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `no sideways scroll at ${w}`); }
  await p.getByRole('button', {name: 'Done'}).click(); assert.ok(await mins(p) <= 30, 'balance limit holds'); assert.deepEqual(errors, []); console.log('browser checks passed');
} finally { await b.close(); srv.close(); }
