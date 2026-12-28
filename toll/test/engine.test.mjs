import test from 'node:test'; import assert from 'node:assert/strict'; import vm from 'node:vm';
import {Engine, Bank, validatePack, replay, balance, schedule, selectQuestion, topicStats, dayKey, DAY, MIN} from '../engine.js';
import {stamp, unlockLink} from '../shortcuts.js';
import {bank, topics, packs, read, seeded} from './load.mjs';

const T0 = new Date(2026, 11, 28, 9, 0).getTime();
const make = (events = [], seed = 1) => { let n = 0; return new Engine(bank(), events, {rand: seeded(seed), uid: () => `x${seed}-${events.length}-${n++}`}); };
const run = (e, r) => { e.load([...e.events, ...r.events]); return r; };
const setTo = (e, v, t = T0 - 1) => e.load([...e.events, e.ev('set', t, {v})]);
// answers the next question correctly or not and returns the result
function answer(e, t, ok, opt = {}) {
  const v = run(e, e.next(t, opt)).view, q = e.bank.questions.get(v.id), good = v.show.ord.indexOf(q.a);
  return run(e, e.submit(ok ? good : (good + 1) % 4, 60, t + 1000, opt));
}

test('topic ids are identical to the ones the tracker builds', () => {
  const src = read('app.js'), a = src.indexOf('const slug='), b = src.indexOf('const T=Object.fromEntries');
  const w = {}; vm.runInNewContext(read('outline.js') + src.slice(a, b) + ';window.ids=TOPICS.map(t=>t.id)', {window: w});
  assert.deepEqual([...topics.keys()], [...w.ids]);
});

test('validator rejects broken questions and accepts the shipped packs', () => {
  for (const p of packs) assert.deepEqual(validatePack(p, topics), []);
  const good = packs[0].questions[0], bad = x => validatePack({schema: 1, id: 't', questions: [{...good, ...x}]}, topics);
  assert.deepEqual(bad({}), []);
  for (const x of [{t: 'nope'}, {d: 6}, {c: ['a', 'b', 'c']}, {c: ['a', 'a', 'b', 'c']}, {a: 4}, {a: null}, {w: ['x']}, {x: ''}, {p: 'missing'}, {x: 'As shown above, choice B is wrong here.'}])
    assert.ok(bad(x).length, JSON.stringify(x));
  assert.ok(validatePack({schema: 1, id: 't', questions: [good, good]}, topics).length);
  assert.throws(() => new Bank(topics, [{schema: 1, id: 't', questions: []}]));
});

test('a shown question survives a reload and cannot be swapped by leaving', () => {
  const e = make(), v = run(e, e.next(T0)).view;
  for (let i = 0; i < 20; i++) { const r = make(e.events, i + 50).next(T0 + i * MIN); assert.equal(r.view.id, v.id); assert.deepEqual(r.view.choices, v.choices); assert.equal(r.events.length, 0); }
});

test('shuffled choices are graded and explained correctly', () => {
  for (let s = 1; s < 200; s++) {
    const e = make([], s), v = run(e, e.next(T0)).view, q = e.bank.questions.get(v.id);
    for (let slot = 0; slot < 4; slot++) {
      const r = e.submit(slot, 10, T0);
      assert.equal(r.ok, v.choices[slot] === q.c[q.a]);
      assert.equal(v.choices[r.correctSlot], q.c[q.a]);
      assert.equal(r.reasons[slot], q.w[q.c.indexOf(v.choices[slot])]);
    }
  }
});

test('an answer cannot be submitted twice', () => {
  const e = make(), v = run(e, e.next(T0)).view, first = e.submit(0, 5, T0), again = e.submit(0, 5, T0);
  assert.equal(first.events[0].id, again.events[0].id, 'same id, so storage rejects the duplicate');
  run(e, first); assert.throws(() => e.submit(0, 5, T0)); assert.ok(v);
});

test('a run of 1, 2, 3 pays 5, 15, 25 minutes in total, then restarts; a miss pays nothing and resets', () => {
  const e = make(); setTo(e, {dailyCap: 0, maxBalance: 999, wrongDelay: 0});
  assert.deepEqual([1, 2, 3, 4].map(i => answer(e, T0 + i * MIN, true).reward.s / 60), [5, 10, 10, 5]);
  assert.equal(answer(e, T0 + 6 * MIN, false).reward, null);
  assert.equal(answer(e, T0 + 7 * MIN, true).reward.s / 60, 5);
  assert.equal(e.summary(T0 + 8 * MIN).balance / 60, 35);
});

test('app rates scale the ladder; daily cap and maximum balance hold', () => {
  const e = make(); setTo(e, {maxBalance: 999, dailyCap: 25});
  assert.equal(answer(e, T0, true, {app: 'reddit'}).reward.s / 60, 10);
  const r = answer(e, T0 + MIN, true, {app: 'reddit'}).reward; assert.equal(r.s / 60, 15); assert.equal(r.limit, 'daily');
  assert.equal(answer(e, T0 + 2 * MIN, true).reward.s, 0);
  const f = make(); for (let i = 0; i < 6; i++) answer(f, T0 + i * MIN, true); assert.equal(f.summary(T0 + 10 * MIN).balance / 60, 50);
  const g = make(); setTo(g, {maxBalance: 30}); for (let i = 0; i < 6; i++) answer(g, T0 + i * MIN, true); assert.equal(g.summary(T0 + 10 * MIN).balance / 60, 30);
});

test('unlocking spends minutes, extends time left, and locking early gives back only what is unused', () => {
  const e = make(); setTo(e, {dailyCap: 0, maxBalance: 60}); answer(e, T0, true); answer(e, T0 + 2000, true); const now = T0 + MIN, put = ev => e.load([...e.events, ...ev]);
  put(e.unlock('instagram', 300, now)); assert.equal(e.until('instagram', now), now + 5 * MIN); assert.equal(balance(e.S, now), 600);
  put(e.unlock('instagram', 300, now + MIN)); assert.equal(e.until('instagram', now + MIN), now + 10 * MIN);
  assert.throws(() => e.unlock('reddit', 301, now + MIN)); assert.deepEqual(Object.keys(e.openApps(now + MIN)), ['instagram']);
  put(e.lock('instagram', now + 3 * MIN)); assert.equal(balance(e.S, now + 3 * MIN), 300 + 7 * 60); assert.equal(e.until('instagram', now + 3 * MIN), 0);
  assert.deepEqual(e.lock('instagram', now + 3 * MIN), []); assert.deepEqual(e.openApps(now + 4 * MIN), {});
  put(e.unlock('instagram', 60, now + 4 * MIN)); put(e.lock('instagram', now + 4 * MIN + 30000)); assert.equal(balance(e.S, now + 5 * MIN), 300 + 7 * 60 - 30, 'an earlier, already locked unlock is not paid back again');
});

test('unused minutes carry over, up to the maximum; old midnight minutes are kept only if still valid', () => {
  const e = make(); for (let i = 0; i < 6; i++) answer(e, T0 + i * MIN, true); assert.equal(balance(e.S, T0 + DAY), 3000);
  assert.equal(answer(e, T0 + DAY, true).reward.s, 300); assert.equal(answer(e, T0 + DAY + MIN, true).reward.s, 300); assert.equal(answer(e, T0 + DAY + 2 * MIN, true).reward.limit, 'balance'); assert.equal(balance(e.S, T0 + 9 * DAY), 3600);
  const f = make(), old = (id, t, exp) => ({id, k: 'earn', t, s: 300, exp}), mid = new Date(2026, 11, 29).getTime(); f.load([old('x', T0 - DAY, new Date(2026, 11, 28).getTime()), old('y', T0, mid)]);
  f.load([...f.events, ...f.keepOld(T0 + MIN)]); assert.equal(balance(f.S, mid + DAY), 300); assert.deepEqual(f.keepOld(T0 + 2 * MIN), []);
});

test('with midnight expiry on, minutes lapse and returned minutes keep the original expiry', () => {
  const e = make(); setTo(e, {expiry: 'day'}); answer(e, T0, true); const midnight = new Date(2026, 11, 29).getTime();
  e.load([...e.events, ...e.unlock('instagram', 300, midnight - 2 * MIN)]); e.load([...e.events, ...e.lock('instagram', midnight - MIN)]);
  assert.equal(balance(e.S, midnight - 1), 240); assert.equal(balance(e.S, midnight), 0);
});

test('the message to Shortcuts matches what the check shortcut compares', () => {
  const t = new Date(2026, 0, 5, 9, 7, 3).getTime(); assert.equal(stamp(t), '20260105090703');
  const link = unlockLink({instagram: t}, 5, 'instagram://'), q = new URL(link).searchParams;
  assert.ok(link.startsWith('shortcuts://run-shortcut?name=Toll%20Unlock&input=text&text=')); assert.equal(q.get('name'), 'Toll Unlock');
  assert.deepEqual(JSON.parse(q.get('text')), {state: {instagram: '20260105090703'}, min: 5, open: 'instagram://'});
  assert.ok(Number(stamp(t)) < Number(stamp(t + 1000)) && Number.isSafeInteger(Number(stamp(t))));
});

test('spaced repetition: misses return soon, intervals grow, early repeats change nothing', () => {
  let r = schedule(null, false, false, T0); assert.equal(r.due, T0 + 10 * MIN);
  r = schedule(r, true, false, r.due); assert.equal(r.iv, 1);
  const early = schedule(r, true, false, r.due - MIN); assert.equal(early.due, r.due); assert.equal(early.iv, r.iv);
  const iv = []; for (let i = 0; i < 5; i++) { r = schedule(r, true, false, r.due); iv.push(r.iv); }
  assert.ok(iv.every((x, i) => !i || x > iv[i - 1])); assert.ok(iv.at(-1) <= 180);
  assert.ok(schedule(null, true, true, T0).iv < schedule(null, true, false, T0).iv);
});

test('weak topics come up more, but never take over; no topic three times running', () => {
  const b = bank(), weak = 'cp.physics.fluids', ev = [];
  // ample unseen questions per topic, so the mix is measured rather than the size of the pack
  for (const t of topics.keys()) for (let i = 0; i < 30; i++) b.questions.set(`${t}-${i}`, {id: `${t}-${i}`, t, d: 1 + i % 5, q: 'x', c: [], a: 0});
  for (const t of topics.keys()) for (let i = 0; i < 4; i++) ev.push({id: `${t}${i}`, k: 'ans', t: T0 - DAY + i, q: `h-${t}-${i}`, topic: t, ok: t !== weak, sec: 60});
  const S = replay(ev), rand = seeded(7); let hit = 0; const seq = [], N = 1500;
  for (let i = 0; i < N; i++) { const {q} = selectQuestion(S, b, T0, rand); S.recentShown.push(q.id); seq.push(q.t); if (q.t === weak) hit++; }
  assert.ok(hit / N > 0.15 && hit / N < 0.6, `weak share ${hit / N}`);
  assert.ok(new Set(seq).size > 80, 'still covers other topics');
  for (let i = 2; i < N; i++) assert.ok(!(seq[i] === seq[i - 1] && seq[i] === seq[i - 2]));
});

test('one miss does not mark a topic weak; repeated misses do', () => {
  const b = bank(), a = (n, ok) => Array.from({length: n}, (_, i) => ({id: 'z' + i, k: 'ans', t: T0 + i, q: 'enz-1', topic: 'bb.biochemistry.enzymes', ok, sec: 50}));
  const lv = ev => topicStats(replay(ev), b, T0 + 10).get('bb.biochemistry.enzymes').level;
  assert.equal(lv(a(1, false)), 'new'); assert.equal(lv(a(3, false)), 'weak'); assert.equal(lv(a(12, true)), 'mastered');
});

test('filters: CARS off, subject off, difficulty, reported questions', () => {
  const e = make(); setTo(e, {cars: false, offSubjects: ['cp.physics'], minDiff: 3});
  for (let i = 0; i < 150; i++) { const {q} = selectQuestion(e.S, e.bank, T0, e.rand), t = topics.get(q.t); assert.ok(t.section !== 'cars' && t.sid !== 'cp.physics' && q.d >= 3); }
  const f = make(), v = run(f, f.next(T0)).view; f.load([...f.events, f.ev('report', T0 + 1, {q: v.id, on: true})]);
  assert.notEqual(run(f, f.next(T0 + 2)).view.id, v.id);
  const g = make(); setTo(g, {cars: false, offSubjects: [...topics.values()].map(t => t.sid)}); assert.ok(g.next(T0).empty);
});

test('at the gate a wrong answer imposes a short wait; practice does not', () => {
  const e = make(); answer(e, T0, false, {mode: 'gate'}); assert.ok(e.next(T0 + 5000).wait > 0); assert.ok(e.next(T0 + 17000).view);
  const p = make(); answer(p, T0, false); assert.ok(p.next(T0 + 2000).view);
});

test('60 days of use: every question is reached, misses return, streak and totals are right', () => {
  const e = make([], 3), rand = seeded(9), missed = new Map(); let returned = 0;
  for (let d = 0; d < 60; d++) for (let i = 0; i < 20; i++) {
    const day = new Date(T0); day.setDate(day.getDate() + d); const t = day.getTime() + i * 20 * MIN;
    const r = answer(e, t, rand() < 0.65), a = r.events[0]; if (missed.has(a.q)) returned++; if (!a.ok) missed.set(a.q, t);
    if (balance(e.S, t + 2000)) e.load([...e.events, ...e.unlock('instagram', balance(e.S, t + 2000), t + 2000)]);
  }
  const end = e.events.at(-1).t, s = e.summary(end);
  assert.equal(s.total, 1200); assert.equal(s.streak, 60); assert.equal(new Set(e.S.answers.map(a => a.q)).size, e.bank.questions.size); assert.ok(returned > 50);
  for (const [d, sec] of Object.entries(e.S.earnedByDay)) assert.ok(sec <= 3600, d);
  assert.equal(dayKey(end), Object.keys(e.S.earnedByDay).sort().at(-1));
});

test('a passage stays until its questions are done; weak-topic practice gives only standalone questions on weak topics', () => {
  const e = make([], 5), first = [...e.bank.questions.values()].find(q => q.p === 'altitude'); e.load([e.ev('show', T0, {q: first.id, ord: [0, 1, 2, 3], m: 'practice'})]); run(e, e.submit(0, 60, T0 + 1000));
  const ids = []; for (let i = 1; i <= 5; i++) ids.push(answer(e, T0 + i * MIN, i % 2 === 0) && e.S.answers.at(-1).q);
  assert.deepEqual(ids, [...e.bank.questions.values()].filter(q => q.p === 'altitude').slice(1).map(q => q.id)); assert.notEqual(e.bank.questions.get(run(e, e.next(T0 + 9 * MIN)).view.id).p, 'altitude');
  const f = make([], 6); assert.ok(f.next(T0, {focus: true}).empty, 'nothing known yet');
  f.priors = {'cp.physics.magnetism': {n: 30, acc: 0.4}, 'bb.biochemistry.lipids': {n: 30, acc: 0.68}, 'ps.psychology.stress': {n: 30, acc: 0.9}};
  assert.deepEqual(f.weak(T0).map(t => t.name), ['Magnetism', 'Lipids']);
  for (let i = 0; i < 9; i++) { answer(f, T0 + i * MIN, false, {focus: true}); const q = f.bank.questions.get(f.S.answers.at(-1).q); assert.ok(!q.p && ['cp.physics.magnetism', 'bb.biochemistry.lipids'].includes(q.t)); }
});
test('Roman-numeral choices are never reordered', () => { const e = make(), q = [...e.bank.questions.values()].find(q => q.keep === 2); assert.ok(q); for (let i = 0; i < 20; i++) { const b = new Bank(topics, [{schema: 1, id: 'one', questions: [q]}]); assert.deepEqual(new Engine(b, [], {rand: seeded(i)}).next(T0).view.show.ord, [0, 1, 2, 3]); } });
