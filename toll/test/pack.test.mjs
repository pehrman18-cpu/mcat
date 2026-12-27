// Recomputes every calculation question from its inputs and checks the pack for giveaways.
import test from 'node:test'; import assert from 'node:assert/strict'; import {packs, topics, read} from './load.mjs'; import {PACKS} from '../engine.js'; import {build} from '../tools/packs.mjs';
const Q = new Map(packs.flatMap(p => p.questions).map(q => [q.id, q]));
const sup = {'⁰': 0, '¹': 1, '²': 2, '³': 3, '⁴': 4, '⁵': 5, '⁶': 6, '⁷': 7, '⁸': 8, '⁹': 9, '⁻': '-'};
const num = s => { let m; s = s.replace(/−/g, '-').replace(/,/g, '');
  if ((m = s.match(/^([\d.]+) × 10([⁻⁰-⁹¹²³]+)/))) return +m[1] * 10 ** +[...m[2]].map(c => sup[c]).join('');
  if ((m = s.match(/^1 in ([\d.]+)/))) return 1 / +m[1]; if ((m = s.match(/^(\d+)\/(\d+)$/))) return m[1] / m[2];
  if (s === 'F') return 1; return parseFloat(s); };
const calc = {
  'enz-2': 200 * 3 / (2 + 3), 'aa-1': 1 + 1 + 1 - 1 - 1, 'gen-1': 2 / 3 / 4, 'evo-1': 2 * (1 / 50) * (49 / 50), 'acid-1': 4.8 + Math.log10(75 / 25),
  'ksp-1': 1.8e-10 / 0.1, 'kin-1': 3 ** 2 * 0.5, 'stereo-1': 3, 'flu-1': 0.5 * 1000 * ((4 * 0.3) ** 2 - 0.3 ** 2), 'flu-2': 100 * 0.8 ** 4,
  'snd-1': 80 + 10 * Math.log10((2 / 20) ** 2), 'work-1': 5 / 0.5, 'coul-1': 2 / 0.5 ** 2, 'sens-1': 250 * 2 / 100,
};
test('the keyed answer to every numeric question matches a fresh calculation', () => {
  for (const q of Q.values()) if (q.calc) calc[q.id] = Function(`return ${q.calc}`)();
  for (const q of Q.values()) if (q.keep === 1) assert.ok(q.id in calc, `${q.id} needs a calculation here`);
  for (const [id, v] of Object.entries(calc)) { const q = Q.get(id), near = q.c.map(num).map(x => Math.abs(x - v)); assert.equal(near.indexOf(Math.min(...near)), q.a, id); assert.ok(Math.abs(num(q.c[q.a]) - v) <= Math.abs(v) * 0.03, id); }
});
test('number choices are listed in order', () => { for (const q of Q.values()) if (q.keep === 1) { const n = q.c.map(num); assert.ok(n.every((x, i) => !i || x > n[i - 1]), q.id); } });
test('the longest choice is not usually the right one', () => {
  const L = [...Q.values()].filter(q => !q.keep), hit = L.filter(q => q.c.every((c, i) => i === q.a || c.length < q.c[q.a].length));
  assert.ok(hit.length / L.length < 0.35, `${hit.length} of ${L.length}: ${hit.map(q => q.id)}`);
});
test('every section is covered', () => { for (const s of ['cp', 'cars', 'bb', 'ps']) assert.ok([...Q.values()].filter(q => q.t.startsWith(s + '.')).length >= 9); });
test('question ids and texts are unique across packs, and built packs match their source text', () => {
  const all = packs.flatMap(p => p.questions); assert.equal(Q.size, all.length); const seen = new Set(); for (const q of all) { assert.ok(!seen.has(q.q), q.q); seen.add(q.q); }
  for (const [id, j] of Object.entries(build())) assert.equal(read(`toll/packs/${id}.json`), j, 'run: node toll/tools/packs.mjs');
  for (const p of PACKS) assert.ok(read('toll/sw.js').includes(`./packs/${p}.json`), p);
});
test('exam format: three or more questions on every science topic, sets of 4 to 6 (5 to 7 for CARS), CARS passages of exam length', () => {
  const n = {}, sets = {}; for (const q of Q.values()) { n[q.t] = (n[q.t] || 0) + 1; if (q.p) (sets[q.p] ||= []).push(q); }
  for (const t of topics.keys()) if (!t.startsWith('cars.')) assert.ok(n[t] >= 3, `${t}: ${n[t] || 0}`);
  for (const p of packs.slice(1).flatMap(p => p.passages)) { const k = sets[p.id].length, cars = sets[p.id][0].t.startsWith('cars'), w = p.text.split(/\s+/).length;
    assert.ok(cars ? k >= 5 && k <= 7 && w >= 500 && w <= 660 : k >= 4 && k <= 6, `${p.id} ${k} ${w}`); assert.ok(cars || /Table 1|\[figure 1\]/.test(p.text) || p.id === 'pet', p.id);
    for (const m of p.text.matchAll(/\[figure (\d+)\]/g)) for (const s of p.figs[m[1] - 1].series) assert.equal(s.v.length, (p.figs[m[1] - 1].xs || p.figs[m[1] - 1].cats).length); }
});
test('right answers are spread over the four positions as written', () => { const c = [0, 0, 0, 0]; for (const p of packs.slice(1)) for (const q of p.questions) c[q.a]++; assert.ok(Math.min(...c) > 0.15 * c.reduce((a, b) => a + b), String(c)); });
