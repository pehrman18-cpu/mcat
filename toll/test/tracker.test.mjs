import test from 'node:test'; import assert from 'node:assert/strict';
import {topicCode, dayItems, priorsFrom, readLink, validUrl} from '../tracker.js'; import {replay, topicStats, selectQuestion} from '../engine.js'; import {topics, bank, seeded} from './load.mjs';
const T0 = new Date(2026, 11, 28, 9).getTime(), ans = (q, topic, ok, t) => ({id: q + t, k: 'ans', t, q, topic, ok, sec: 30});
test('every topic has its own short code', () => assert.equal(new Set([...topics.keys()].map(topicCode)).size, topics.size));
test('a day is sent as first tries, correct first tries and repeats; reported questions are left out', () => {
  const a = 'cp.physics.fluids', S = replay([ans('q1', a, false, T0), ans('q1', a, true, T0 + 1), ans('q2', a, true, T0 + 2), ans('bad', a, false, T0 + 3), {id: 'r', k: 'report', q: 'bad', on: true, t: T0 + 4}, ans('q1', a, true, T0 + 864e5)]);
  assert.deepEqual(dayItems(S, 'd'), {'x:2026-12-28:d': `${topicCode(a)} 2 1 1`, 'x:2026-12-29:d': `${topicCode(a)} 0 0 1`});
});
test('a year of heavy use stays small in the script\'s shared storage', () => {
  const ids = [...topics.keys()], ev = []; for (let d = 0; d < 365; d++) for (let i = 0; i < 20; i++) ev.push(ans(`q${d}-${i}`, ids[(d * 7 + i * 5) % ids.length], i % 3 > 0, T0 + d * 864e5 + i));
  const size = Object.entries(dayItems(replay(ev), 'stabcdef')).reduce((a, [k, v]) => a + k.length + JSON.stringify({v, ts: Date.now(), dev: 'stabcdef'}).length + 2, 0); assert.ok(size < 130e3, `${size} bytes`);
});
test('tracker results set the starting point, and results here outweigh them', () => {
  const weak = 'cp.physics.fluids', strong = 'cp.physics.circuits', P = priorsFrom({'r:1': {t: weak, src: 'uw', n: 20, c: 6}, 'r:2': {t: strong, src: 'aamc', n: 10, c: 9}, 'r:3': {t: weak, src: 'toll', n: 50, c: 50}, 'r:4': {t: weak, src: 'uw', n: 50, c: 50, s: 1}, 'r:5': {t: 'gone', src: 'uw', n: 5, c: 1}}, topics);
  assert.deepEqual(Object.keys(P).sort(), [strong, weak].sort()); assert.equal(P[weak].acc, 0.3);
  const lv = (ev, t) => topicStats(replay(ev), bank(), T0 + 100, P).get(t).level; assert.equal(lv([], weak), 'weak'); assert.equal(lv([], strong), 'mastered');
  assert.notEqual(lv(Array.from({length: 15}, (_, i) => ans('z' + i, weak, true, T0 + i)), weak), 'weak');
  const share = p => { const S = replay([]), r = seeded(4), b = bank(); let n = 0; for (let i = 0; i < 600; i++) n += selectQuestion(S, b, T0, r, p).q.t === weak; return n; }; assert.ok(share(P) > 3 * share({}));
});
test('only links to Google scripts are accepted', () => {
  const mk = u => '#connect=' + Buffer.from(JSON.stringify({u, k: 'krebs-é'})).toString('base64url'), ok = 'https://script.google.com/macros/s/AKf_x-1/exec';
  assert.deepEqual(readLink('https://x.io/toll/' + mk(ok)), {url: ok, key: 'krebs-é'}); assert.ok(validUrl('https://script.google.com/a/macros/school.edu/s/AK1/exec'));
  for (const u of ['https://evil.example/macros/s/a/exec', 'http://script.google.com/macros/s/a/exec', 'https://script.google.com.evil.io/macros/s/a/exec']) assert.equal(readLink(mk(u)), null); assert.equal(readLink('hello'), null);
});
