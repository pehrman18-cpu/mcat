// Runs the tracker and Scroll Toll in separate browser profiles (like a home-screen app and Safari) against the real gcal-script.gs.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import vm from 'node:vm'; import {createRequire} from 'node:module'; import assert from 'node:assert/strict'; import {gzipSync} from 'node:zlib'; import {packs, read} from './load.mjs';
const {chromium, devices} = createRequire(import.meta.url)('playwright'), root = path.resolve(import.meta.dirname, '../..'), shots = process.argv[2], Q = new Map(packs.flatMap(k => k.questions).map(q => [q.q, q]));
const type = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json'};
const srv = http.createServer((q, r) => { let f = path.join(root, new URL(q.url, 'http://x').pathname); if (f.endsWith('/')) f += 'index.html'; if (!fs.existsSync(f)) return r.writeHead(404).end(); r.writeHead(200, {'content-type': type[path.extname(f)] || 'application/octet-stream'}).end(fs.readFileSync(f)); });
await new Promise(ok => srv.listen(0, '127.0.0.1', ok)); const base = `http://127.0.0.1:${srv.address().port}/`, U = 'https://script.google.com/macros/s/TEST/exec', K = 'krebs-atp-1';
const store = {}, props = {getProperties: () => ({...store}), getProperty: k => store[k] ?? null, setProperties: o => Object.assign(store, o), deleteProperty: k => delete store[k]};
const mine = {}, userProps = {getProperties: () => ({...mine}), getProperty: k => mine[k] ?? null, setProperties: o => { for (const v of Object.values(o)) assert.ok(v.length <= 9000); Object.assign(mine, o); }, deleteProperty: k => delete mine[k]};
const gs = vm.createContext({PropertiesService: {getScriptProperties: () => props, getUserProperties: () => userProps}, LockService: {getScriptLock: () => ({waitLock() {}, releaseLock() {}})}, ContentService: {createTextOutput: t => ({setMimeType: () => t}), MimeType: {}}, Session: {getScriptTimeZone: () => 'UTC'}, Utilities: {parseDate: s => new Date(s), formatDate: d => d.toISOString().slice(0, 10)}, CalendarApp: {getAllCalendars: () => []}, console, Date, Math, JSON});
vm.runInContext(read('gcal-script.gs').replace('PUT-YOUR-SECRET-PHRASE-HERE', K), gs);
const b = await chromium.launch(), errors = [], today = new Date().toLocaleDateString('en-CA'), weak = 'cp.physics.fluids';
async function profile() {
  const c = await b.newContext({...devices['iPhone 15 Pro'], defaultBrowserType: undefined, reducedMotion: 'reduce', serviceWorkers: 'block'});
  await c.route(u => u.host !== new URL(base).host, r => r.request().url().startsWith(U) ? r.fulfill({headers: {'access-control-allow-origin': '*'}, contentType: 'application/json', body: r.request().method() === 'POST' ? gs.doPost({postData: {contents: r.request().postData()}}) : gs.doGet({parameter: Object.fromEntries(new URL(r.request().url()).searchParams)})}) : r.abort());
  const p = await c.newPage(); p.on('pageerror', e => errors.push(e.message)); return p;
}
async function tracker(records, sync) {
  const p = await profile(); await p.goto(base + 'toll/toll.css');
  await p.evaluate(s => localStorage.setItem('mcat-mastery-v2', JSON.stringify(s)), {v: 2, onboarded: true, savedAt: 1, settings: {gcalUrl: U, gcalKey: K}, records, ...(sync ? {sync} : {})});
  await p.goto(base); await p.waitForFunction(() => window.MCAT?.S.sync.at); return p;
}
const toll = p => p.evaluate(() => window.MCAT.S.records.filter(r => r.src === 'toll').map(({t, d, n, c, rp}) => ({t, d, n, c, rp})));
try {
  const t1 = await tracker([{id: 'u1', t: weak, src: 'uw', d: today, n: 20, c: 6, flag: 0, tags: {}}, {id: 'u2', t: 'bb.biochemistry.enzymes', src: 'uw', d: today, n: 10, c: 9, flag: 0, tags: {}}]);
  await t1.getByRole('button', {name: /Settings/}).first().click(); await t1.evaluate(() => { navigator.clipboard.writeText = async t => { window.copied = t; }; });
  await t1.getByRole('button', {name: 'Copy connection link'}).click(); const link = await t1.evaluate(() => window.copied); assert.ok(link.startsWith(base + 'toll/#connect='));

  const s = await profile(); await s.goto(base + 'toll/');
  const answer = async ok => { const q = Q.get(await s.locator('legend.stem').innerText()); await s.locator('.opt', {has: s.getByText(ok ? q.c[q.a] : q.c[(q.a + 1) % 4], {exact: true})}).click(); await s.locator('#go').click(); await s.locator('#rh').waitFor(); return q; };
  await s.getByRole('button', {name: 'Answer a question'}).click(); const q1 = await answer(true); await s.getByRole('button', {name: 'Done'}).click();
  await s.getByRole('button', {name: 'Connect to MCAT tracker'}).click(); await s.getByLabel('Connection link').fill('nonsense'); await s.getByRole('button', {name: 'Continue'}).click(); await s.getByRole('alert').waitFor();
  await s.getByLabel('Connection link').fill(link); await s.getByRole('button', {name: 'Continue'}).click(); await s.getByRole('button', {name: 'Connect', exact: true}).click(); await s.getByText(/results on 2 topics/).waitFor(); if (shots) await s.screenshot({path: path.join(shots, 'link.png')});
  await t1.evaluate(() => window.MCAT.syncNow(true)); assert.deepEqual(await toll(t1), [{t: q1.t, d: today, n: 1, c: 1, rp: 0}], 'an answer given before connecting arrives');
  await s.getByRole('button', {name: 'Done'}).click(); await s.getByRole('button', {name: 'Answer a question'}).click(); await answer(false); const key = Object.keys(store).find(k => k.startsWith('k:x:'));
  await s.waitForTimeout(2500); assert.equal(JSON.parse(store[key]).v.split('|').reduce((a, x) => a + +x.split(' ')[1], 0), 2, 'sent by itself after answering');
  await t1.evaluate(() => window.MCAT.syncNow(true)); const got = await toll(t1); assert.equal(got.reduce((a, r) => a + r.n, 0), 2); assert.equal(got.reduce((a, r) => a + r.c, 0), 1);
  await t1.evaluate(() => window.MCAT.syncNow(true)); assert.equal((await toll(t1)).reduce((a, r) => a + r.n, 0), 2, 'syncing again adds nothing');
  assert.ok(!Object.keys(store).some(k => /^k:r:toll/.test(k)), 'the tracker does not send them back'); assert.equal(await t1.evaluate(() => window.MCAT.S.records.filter(r => r.src === 'uw').length), 2, 'UWorld results untouched');
  await t1.evaluate(t => window.MCAT.stats(t), q1.t); for (const v of ['dashboard', 'content', 'practice', 'analytics', 'planner']) { await t1.goto(base + '#' + v); assert.ok(!/NaN|undefined/.test(await t1.locator('#v-' + v).innerText()), v); }
  await t1.reload(); await t1.waitForFunction(() => window.MCAT?.S.records.length); assert.equal((await toll(t1)).length, got.length, 'kept after reload');
  const late = await tracker([], {dev: 'old', since: Date.now() + 1e6, sig: {}}); assert.equal((await toll(late)).reduce((a, r) => a + r.n, 0), 2, 'a device that had skipped them catches up');
  // the Anki deck: sent by the add-on, stored apart from the sync data, picked up by Scroll Toll
  const big = Array.from({length: 400}, (_, i) => [i + 1, `Invented fact number ${i} ${Math.random().toString(36).repeat(3)} is about {{c1::mitochondria}} here.`, '', ['2A-Cells_Organelles']]);
  const post = (cards, h) => JSON.parse(gs.doPost({postData: {contents: JSON.stringify({key: K, cards: {h, z: gzipSync(JSON.stringify({cards})).toString('base64')}})}})), before = Object.keys(store).length;
  assert.equal(post(big, 'h1').cards, 'h1'); assert.ok(+JSON.parse(mine.cards).n > 1); assert.equal(Object.keys(store).length, before); assert.match(gs.doGet({parameter: {action: 'cards', key: 'bad'}}), /Wrong secret/);
  await s.getByRole('button', {name: 'Done'}).click(); await s.getByRole('button', {name: 'Questions: all topics'}).click(); await s.getByRole('button', {name: 'Sync now'}).click(); await s.getByText('400 cards from Anki').waitFor();
  post(big.slice(0, 3), 'h2'); assert.equal(Object.keys(mine).length, 2, 'old pieces removed'); await s.getByRole('button', {name: 'Sync now'}).click(); await s.getByText('3 cards from Anki').waitFor(); assert.ok(await s.getByRole('radio', {name: /My UWorld deck/}).isChecked());
  await s.getByRole('button', {name: 'Done'}).click(); await s.getByRole('button', {name: 'Questions: my UWorld deck'}).waitFor(); await s.reload(); await s.getByRole('button', {name: 'Questions: my UWorld deck'}).waitFor();
  // CARS answers must not count as Jack Westin passages, and repeats alone must not break any page
  const code = await import('../tracker.js').then(m => m.topicCode), put = (d, v) => { store['k:x:' + d + ':z'] = JSON.stringify({v, ts: Date.now() + 2e6, dev: 'z'}); };
  put(today, `${code('cars.foundations-of-comprehension.main-idea-and-purpose')} 6 4 1`); put('2026-01-05', `${code(weak)} 0 0 3`); await late.evaluate(() => window.MCAT.syncNow(true));
  assert.equal((await toll(late)).filter(r => r.n === 0 && r.rp === 3).length, 1);
  for (const v of ['dashboard', 'content', 'practice', 'analytics']) { await late.goto(base + '#' + v); assert.ok(!/NaN|undefined/.test(await late.locator('#v-' + v).innerText()), v); }
  await late.goto(base + '#dashboard'); const rings = await late.locator('.rnd').allInnerTexts(); console.log(rings.map(x => x.replace(/\s+/g, ' ')).join(' | ')); if (shots) await late.screenshot({path: path.join(shots, 'dash.png')});
  assert.ok(rings.some(x => /^9\b/.test(x)), 'questions: 2 + 6 first tries + 1 repeat'); assert.ok(rings.some(x => /^0\b[\s\S]*(passage|CARS)/i.test(x)), 'no passages counted');
  assert.deepEqual(errors, []); console.log('tracker connection checks passed');
} finally { await b.close(); srv.close(); }
