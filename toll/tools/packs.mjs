// Builds toll/packs/*.json from the text files in toll/packs/src:  node toll/tools/packs.mjs
//   %id title        starts a passage; its paragraphs follow, separated by blank lines ("Table 1. ..." then rows with |, or ~{figure})
//   @id topic d [s]  starts a question (difficulty 1-5, AAMC science skill 1-4), then its text; it belongs to the passage above it
//   # note ids      Anki notes the question tests (private packs only)
//   * right answer   - wrong answer | why it is wrong   = calculation (number choices, lowest first)   > explanation
import fs from 'node:fs'; import {topics} from '../test/load.mjs'; import {validatePack} from '../engine.js';
const dir = new URL('../packs/', import.meta.url), full = new Map([...topics.keys()].map(t => [t.split('.').pop(), t]));
const PACKS = {cp: ['cp-1', 'cp-2'], bb: ['bb-1', 'bb-2'], ps: ['ps-1'], sets: ['sets-1', 'sets-2'], cars: ['cars-1']};
export function parse(src) {
  const passages = [], questions = [];
  for (const block of ('\n' + src.trim()).split(/\n(?=[%@])/).slice(1)) {
    const lines = block.split('\n'), head = lines.shift();
    if (head[0] === '%') { const [, id, title] = head.match(/^%(\S+) (.+)$/), figs = [];
      const text = lines.join('\n').trim().replace(/^~(\{.*\})$/gm, (_, j) => `[figure ${figs.push(JSON.parse(j))}]`); passages.push({id, title, text, ...(figs.length ? {figs} : {})}); continue; }
    const [id, topic, d, s] = head.slice(1).split(' '), q = {id, t: full.get(topic) || topic, d: +d, ...(s ? {s: +s} : {}), ...(passages.length ? {p: passages.at(-1).id} : {}), q: [], c: [], a: -1, w: [], x: ''};
    for (const l of lines.filter(l => l.trim())) {
      const k = l.slice(0, 2), v = l.slice(2).trim();
      if (k === '* ') { if (q.a >= 0) throw new Error(id + ': two right answers'); q.a = q.c.push(v) - 1; q.w.push(''); }
      else if (k === '- ') { const i = v.lastIndexOf(' | '); if (i < 0) throw new Error(id + ': no reason for ' + v); q.c.push(v.slice(0, i)); q.w.push(v.slice(i + 3)); }
      else if (k === '= ') { q.calc = v; q.keep = 1; }
      else if (k === '> ') q.x = v;
      else if (k === '# ') q.n = v.split(' ').map(Number);
      else if (q.c.length) throw new Error(`${id}: cannot read "${l}"`); else q.q.push(l);
    }
    q.q = q.q.join('\n'); if (/^I\. /m.test(q.q)) q.keep = 2; // Roman-numeral lists keep their printed order
    questions.push(q);
  }
  return {passages, questions};
}
export const build = () => Object.fromEntries(Object.entries(PACKS).map(([id, files]) => {
  const parts = files.map(f => parse(fs.readFileSync(new URL(`src/${f}.txt`, dir), 'utf8')));
  return [id, JSON.stringify({schema: 1, id, version: 1, title: id, passages: parts.flatMap(p => p.passages), questions: parts.flatMap(p => p.questions)})];
}));
// node toll/tools/packs.mjs in.txt out.json  builds one private pack. Keep such files out of this public repository.
if (process.argv[1] === new URL(import.meta.url).pathname && process.argv[3]) {
  const [, , from, to] = process.argv, pack = {schema: 1, id: 'deck', version: 1, title: 'My deck', ...parse(fs.readFileSync(from, 'utf8'))}, bad = validatePack(pack, topics);
  if (bad.length) throw new Error(bad.join('\n')); fs.writeFileSync(to, JSON.stringify(pack)); console.log(to, pack.questions.length);
} else if (process.argv[1] === new URL(import.meta.url).pathname) for (const [id, j] of Object.entries(build())) { fs.writeFileSync(new URL(id + '.json', dir), j); console.log(id, JSON.parse(j).questions.length); }
