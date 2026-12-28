// The user's own Anki deck as a question source. Cards and the questions written from them stay on the device (and in the
// user's own Google script); none of it is part of this site's files.
//   written questions: an imported pack whose questions carry n = [ids of the Anki notes they test]
//   quick cards: made here from fill-in-the-blank notes that have no written question yet
const p = (h, s) => s.split(' ').map(x => h + '.' + x);
// AAMC content categories, same as in the tracker's app.js
export const CATS = {
  '1A': p('bb.biochemistry', 'amino-acids protein-structure protein-function-and-analysis enzymes'),
  '1B': p('bb.molecular-biology-and-genetics', 'dna-replication transcription-and-rna-processing translation gene-regulation biotechnology mutations-and-dna-repair'),
  '1C': p('bb.molecular-biology-and-genetics', 'mendelian-genetics meiosis-and-genetic-variation evolution-and-population-genetics'),
  '1D': p('bb.biochemistry', 'bioenergetics glycolysis-and-gluconeogenesis citric-acid-cycle oxidative-phosphorylation glycogen-and-pentose-phosphate-pathway lipid-and-protein-metabolism metabolic-regulation'),
  '2A': p('bb.cell-biology', 'membranes-and-transport organelles-and-cytoskeleton tissues-and-stem-cells'),
  '2B': p('bb.cell-biology', 'prokaryotes-and-viruses'),
  '2C': [...p('bb.cell-biology', 'cell-cycle-and-cancer'), ...p('bb.organ-systems', 'reproduction-and-development')],
  '3A': [...p('bb.organ-systems', 'nervous-system endocrine-system'), ...p('bb.cell-biology', 'cell-signaling')],
  '3B': p('bb.organ-systems', 'cardiovascular-system respiratory-system immune-and-lymphatic-systems digestive-system renal-system musculoskeletal-system integumentary-system'),
  '4A': p('cp.physics', 'kinematics-and-vectors forces-and-newton-s-laws equilibrium-and-torque work-energy-and-power momentum'),
  '4B': [...p('cp.physics', 'fluids'), ...p('cp.general-chemistry', 'gas-phase')],
  '4C': [...p('cp.physics', 'electrostatics circuits magnetism'), ...p('cp.general-chemistry', 'electrochemistry')],
  '4D': [...p('cp.physics', 'waves-and-periodic-motion sound light-and-em-radiation geometric-optics'), ...p('cp.organic-chemistry', 'spectroscopy')],
  '4E': [...p('cp.general-chemistry', 'atomic-structure periodic-trends'), ...p('cp.physics', 'atomic-and-nuclear-phenomena')],
  '5A': p('cp.general-chemistry', 'solutions acids-and-bases'),
  '5B': [...p('cp.general-chemistry', 'chemical-bonding intermolecular-forces'), ...p('cp.organic-chemistry', 'isomerism-and-stereochemistry')],
  '5C': p('cp.organic-chemistry', 'separation-and-purification'),
  '5D': p('cp.organic-chemistry', 'nomenclature-and-functional-groups reactivity-principles substitution-and-elimination alcohols-and-ethers aldehydes-and-ketones carboxylic-acids-and-derivatives amines aromatic-compounds'),
  '5E': [...p('cp.general-chemistry', 'thermochemistry kinetics equilibrium phases-and-phase-diagrams'), ...p('cp.physics', 'thermodynamics')],
  '6A': p('ps.psychology', 'sensation perception'),
  '6B': p('ps.psychology', 'attention-and-consciousness psychoactive-drugs-and-addiction memory cognition-language-and-intelligence'),
  '6C': p('ps.psychology', 'emotion stress'),
  '7A': p('ps.psychology', 'biological-bases-of-behavior personality psychological-disorders motivation-and-attitudes'),
  '7B': p('ps.social-psychology', 'social-influence socialization'),
  '7C': p('ps.psychology', 'learning motivation-and-attitudes'),
  '8A': [...p('ps.social-psychology', 'self-concept-and-identity'), ...p('ps.psychology', 'developmental-psychology')],
  '8B': p('ps.social-psychology', 'social-perception-and-bias'),
  '8C': p('ps.social-psychology', 'social-interaction'),
  '9A': p('ps.sociology', 'sociological-theories social-institutions culture'),
  '9B': p('ps.sociology', 'demographics'),
  '10A': p('ps.sociology', 'social-stratification-and-inequality'),
};
const words = s => new Set(String(s).toLowerCase().replace(/([a-z])s\b/g, '$1').match(/[a-z]{4,}/g) || []);
// Best topic for a card: the AAMC category in its tags narrows it down, then shared words decide.
export function topicOf(tags, text, topics) {
  const cats = tags.map(t => t.match(/(?:^|::)(10A|[1-9][A-E])(?=[-_:\s]|$)/)?.[1]).filter(c => CATS[c]);
  const cand = cats.length ? [...new Set(cats.flatMap(c => CATS[c]))] : [...topics.keys()].filter(t => !t.startsWith('cars.'));
  const inTags = words(tags.join(' ').replace(/[_-]/g, ' ')), inText = words(text); let best = null, top = cats.length ? -1 : 0;
  for (const id of cand) { if (!topics.has(id)) continue; let s = 0; const t = topics.get(id), name = words(t.name);
    for (const w of name) s += (inTags.has(w) ? 3 : 0) + (inText.has(w) ? 2 : 0);
    for (const w of words(t.about)) if (!name.has(w)) s += (inTags.has(w) ? 1 : 0) + (inText.has(w) ? 2 : 0);
    if (s > top) { top = s; best = id; } }
  return best;
}

const CLOZE = /\{\{c(\d+)::(.*?)(?:::(.*?))?\}\}/g, words3 = s => s.trim().split(/\s+/).length;
// note = [id, text, extra, tags]. Returns null when it cannot work as plain text (pictures, typeset equations, no blanks).
export function quickCard([nid, text, extra, tags], topics) {
  if (/\[IMG\]|\\\(|\\\[/.test(text)) return null;
  const blanks = [...text.matchAll(CLOZE)].map(m => ({n: m[1], a: m[2].trim()})).filter(b => b.a), by = {}; if (!blanks.length) return null;
  for (const b of blanks) (by[b.n] ||= []).push(b.a);
  // one question per note: the blank that is quickest to answer
  const n = Object.keys(by).sort((a, b) => by[a].length - by[b].length || (words3(by[a][0]) > 3) - (words3(by[b][0]) > 3) || a - b)[0];
  const full = text.replace(CLOZE, '$2').replace(/\s+/g, ' ').trim(), t = topicOf(tags, full, topics); if (!t) return null;
  const q = text.replace(CLOZE, (_, k, a, hint) => k === n ? `_____${hint ? ` (${hint.trim()})` : ''}` : a).replace(/\s+/g, ' ').trim();
  return words3(q) < 3 ? null : {id: `card-${nid}`, t, d: 2, card: true, n: [nid], q, ans: by[n], full, x: (extra || '').replace(/\b(Khan Academy|YouTube|Wikipedia) Link\b/g, '').trim()};
}
const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\b(a|an|the)\b/g, ' ').replace(/[^a-z0-9α-ω+\-]+/g, ' ').replace(/([a-z]{3,})s\b/g, '$1').replace(/\s+/g, ' ').trim();
// True only for a clear match. Anything else is shown beside the answer, and the user decides.
export function matches(typed, answers) {
  const got = norm(typed); if (!got || answers.length !== 1) return false; const a = answers[0];
  return [a, a.replace(/\(.*?\)/g, ' '), ...a.split(/\s*\/\s*/)].map(norm).filter(Boolean).includes(got);
}

// Puts the deck into the question bank, replacing the previous copy. cards = notes from the sync, or null if it is not set up.
export function setDeck(bank, pack, cards, keep) {
  for (const id of bank.deck?.all || []) if (id !== keep) bank.questions.delete(id);
  const have = cards && new Set(cards.map(c => c[0])), out = {all: [], ids: new Set(), written: 0, quick: 0, waiting: 0}, done = new Set();
  if (pack?.questions?.length) {
    bank.add(pack);
    for (const q of pack.questions) {
      out.all.push(q.id); (q.n || []).forEach(n => done.add(n));
      if (!have || !q.n || q.n.some(n => have.has(n))) { out.ids.add(q.id); out.written++; } else if (q.id !== keep) bank.questions.delete(q.id);
    }
  }
  for (const c of cards || []) {
    if (done.has(c[0]) || /\{\{c1::placeholder\}\}/i.test(c[1])) continue; const q = quickCard(c, bank.topics);
    if (q) { bank.questions.set(q.id, q); out.all.push(q.id); out.ids.add(q.id); out.quick++; } else out.waiting++;
  }
  if (keep && !out.all.includes(keep) && bank.questions.has(keep) && bank.deck?.all.includes(keep)) out.all.push(keep); // still on screen: removed next time
  out.topics = new Set([...out.ids].map(i => bank.questions.get(i).t)); bank.deck = out; return out;
}
// A later file adds to the earlier one; a question with the same id is replaced.
export function mergePacks(old, add) { const m = new Map((old?.questions || []).map(q => [q.id, q])); add.questions.forEach(q => m.set(q.id, q)); return {...add, questions: [...m.values()]}; }
export async function unpack(z) {
  const bytes = Uint8Array.from(atob(z), c => c.charCodeAt(0));
  return JSON.parse(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text()).cards;
}
