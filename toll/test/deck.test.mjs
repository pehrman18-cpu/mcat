import test from 'node:test'; import assert from 'node:assert/strict'; import vm from 'node:vm'; import {gzipSync} from 'node:zlib';
import {setDeck, quickCard, matches, topicOf, mergePacks, unpack, CATS} from '../deck.js'; import {Engine, replay, selectQuestion, DAY} from '../engine.js'; import {dayItems} from '../tracker.js'; import {topics, bank, seeded, read} from './load.mjs';
const T0 = new Date(2026, 11, 28, 9).getTime(), CARDS = [ // invented cards
  [1, 'The powerhouse of the cell is the {{c1::mitochondrion}}.', 'Makes ATP.', ['x::B/B::2A-Assembly_of_Cells', 'Organelles_and_Cytoskeleton']], [2, 'The hormone insulin {{c1::lowers::raises or lowers}} blood glucose and is made in the {{c2::pancreas}}.', '', ['3A-Nervous_and_Endocrine_Systems']],
  [3, '[IMG] This is {{c1::glycine}}.', '', []], [4, 'Ohm\'s law: {{c1::\\(V=IR\\)}}', '', []], [5, 'Enzymes speed up reactions by lowering {{c1::activation energy}}.', '', ['1A-Proteins']], [6, 'Nothing to learn here. {{c1::Placeholder}}', '', []]];
const Qn = (id, t, n) => ({id, t, d: 3, n, q: `Written question about ${id}, which of these?`, c: ['one', 'two', 'three', 'four'], a: 1, w: ['wrong because one', '', 'wrong because three', 'wrong because four'], x: 'An explanation that is long enough.'});
const PACK = {schema: 1, id: 'deck', questions: [Qn('uw-a', 'bb.biochemistry.enzymes', [5]), Qn('uw-b', 'cp.physics.circuits', [4, 99]), Qn('uw-c', 'cp.physics.fluids', [77])]};
const setTo = (e, v) => e.load([...e.events, e.ev('set', 1, {v})]), eng = cards => { let n = 0; const e = new Engine(bank(), [], {rand: seeded(3), uid: () => 'i' + n++}); setDeck(e.bank, PACK, cards); setTo(e, {source: 'deck'}); return e; };
test('written questions follow the deck; new cards become quick cards; pictures and equations wait', () => {
  const b = bank(), n = b.questions.size, d = setDeck(b, PACK, CARDS); assert.deepEqual([...d.ids].sort(), ['card-1', 'card-2', 'uw-a', 'uw-b']); assert.equal(d.waiting, 1); assert.equal(d.quick, 2);
  assert.equal(setDeck(b, PACK, null).written, 3, 'without the sync every written question is used'); setDeck(b, null, null); assert.equal(b.questions.size, n, 'removing the deck leaves the built-in questions');
});
test('quick cards hide one blank, show the hint and find a topic', () => {
  const [a, b] = CARDS.map(c => quickCard(c, topics)); assert.equal(a.q, 'The powerhouse of the cell is the _____.'); assert.equal(a.t, 'bb.cell-biology.organelles-and-cytoskeleton'); assert.ok(b.q.startsWith('The hormone insulin _____ (raises or lowers) blood')); assert.equal(b.t, 'bb.organ-systems.endocrine-system'); assert.ok(b.full.includes('lowers blood') && !b.full.includes('{{'));
  assert.equal(topicOf([], 'zzz qqq', topics), null); assert.ok(Object.values(CATS).flat().every(t => topics.has(t)));
});
test('categories are the same as in the tracker', () => {
  const src = read('app.js'), ux = src.match(/^const ux=.*$/m)?.[0] || 'const ux=(h,s)=>s.split(" ").map(x=>h+"."+x);', c = vm.runInNewContext(ux + src.match(/const AAMC_CAT=\{[\s\S]*?\n\s*\};?/)[0] + ';AAMC_CAT'); for (const k in CATS) assert.deepEqual([...c[k]], CATS[k], k);
});
test('typed answers: only clear matches pass', () => {
  for (const [t, a] of [['Mitochondria ', 'mitochondria'], ['the enzymes', 'Enzyme'], ['aqueous', 'aqueous (water)'], ['latent heat', 'heat of transformation/latent heat']]) assert.ok(matches(t, [a]), t);
  for (const [t, a] of [['', 'x'], ['afferent', 'efferent'], ['hypotonic', 'hypertonic'], ['water', 'aqueous (water)']]) assert.ok(!matches(t, [a]), t); assert.ok(!matches('a', ['a', 'b']));
});
test('deck first, then other questions on its topics, never a dead end', () => {
  const e = eng(CARDS), topicsOk = e.bank.deck.topics; let t = T0; const seen = [];
  for (let i = 0; i < 40; i++, t += 60000) { const r = e.next(t); e.load([...e.events, ...r.events]); seen.push(r.view.id); const card = !!r.view.card; e.load([...e.events, ...e.submit(card ? null : r.view.show.ord.indexOf(e.bank.questions.get(r.view.id).a), 9, t + 1000, card ? {right: true} : {}).events]); }
  assert.deepEqual(new Set(seen.slice(0, 4)), e.bank.deck.ids); assert.ok(seen.slice(4).every(id => topicsOk.has(e.bank.questions.get(id).t)));
  assert.ok(seen.slice(4, 12).every(id => !e.bank.deck.ids.has(id))); assert.ok(e.bank.deck.ids.has(e.next(t + 5 * DAY).view.id), 'deck questions come back when due');
  const all = new Set(); const S = replay([]), rand = seeded(5); for (let i = 0; i < 200; i++) all.add(selectQuestion(S, e.bank, T0, rand).q.t.split('.')[0]); assert.equal(all.size, 4, 'source "all" is unchanged');
});
test('quick cards earn time but are not sent to the tracker; an answer needs a verdict', () => {
  const e = eng(CARDS.slice(0, 1)); e.bank.questions.delete('uw-a'); const r = e.next(T0); e.load(r.events.concat(e.events)); assert.equal(r.view.id, 'card-1'); assert.throws(() => e.submit(0, 5, T0 + 1)); const a = e.submit(null, 5, T0 + 1000, {right: true}); assert.equal(a.reward.s, 300); e.load([...e.events, ...a.events]); assert.deepEqual(dayItems(e.S, 'd'), {});
});
test('a question on screen survives a deck update', () => {
  const e = eng(CARDS.slice(0, 1)); let r = e.next(T0); e.load([...e.events, ...r.events]); setDeck(e.bank, PACK, [], e.S.pending.q); assert.equal(e.next(T0 + 1).view.id, r.view.id); assert.ok(!e.bank.deck.ids.size);
  setDeck(e.bank, null, [], null); assert.ok(!e.bank.questions.has(r.view.id));
});
test('files add up, and compressed decks open', async () => {
  assert.equal(mergePacks(PACK, {...PACK, questions: [Qn('uw-a', 'cp.physics.fluids', [5]), Qn('uw-z', 'cp.physics.fluids', [6])]}).questions.length, 4);
  assert.deepEqual(await unpack(gzipSync(JSON.stringify({cards: CARDS})).toString('base64')), CARDS);
});
