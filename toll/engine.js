// Scroll Toll study engine. Pure logic: no DOM, storage or network, so it runs in the browser and in Node tests.
// Everything that happened is an append-only list of events; progress, reviews and minutes are recomputed from it.
//   show  {q, ord, m, app}            a question was put on screen (ord = display order of its choices)
//   ans   {show, q, pick, ok, sec}    it was answered (id is derived from the show id, so it can only be stored once)
//   earn  {ans, s, exp}               seconds credited; exp = when they lapse (null = never)
//   spend {s, app, until} / refund {spend, s, app}   an app was unlocked until that time / locked early, unused time given back
//   keep {}                          minutes that had not lapsed by then no longer lapse
//   flag {q, on} / note {q, text} / report {q, on, text} / set {v}

export const DAY = 864e5, MIN = 6e4;
export const LETTERS = ['A', 'B', 'C', 'D'];

export const DEFAULTS = {
  ladder: [5, 15, 25],          // total minutes for a run of 1, 2, 3 correct; then the run restarts
  dailyCap: 60, maxBalance: 60, // minutes; 0 = no limit on the daily cap
  expiry: 'never',              // 'day' (midnight), 'never' (carries over, up to maxBalance), or minutes as a number
  wrongDelay: 15,               // seconds to read the explanation before the next question
  minDiff: 1, maxDiff: 5,
  cars: true, offSubjects: [],  // subject ids switched off, e.g. 'cp.physics'
  mix: {weak: 40, due: 30, fresh: 20, mastered: 10},
  source: 'all',                // 'deck' = the user's own Anki deck first, other questions on its topics when none are due
  dailyGoal: 20, weeklyGoal: 120, timer: false,
  apps: {instagram: {name: 'Instagram', per: 5, url: 'instagram://'}, tiktok: {name: 'TikTok', per: 5, url: 'tiktok://'}, snapchat: {name: 'Snapchat', per: 5, url: 'snapchat://', sizes: [1, 2, 5, 10]},
    reddit: {name: 'Reddit', per: 10, url: 'reddit://'}, youtube: {name: 'YouTube', per: 10, url: 'youtube://'},
    // Web links are used where no app link is published. If one opens the website instead, the app itself is still unlocked.
    netflix: {name: 'Netflix', per: 10, url: 'nflx://', stream: true}, hulu: {name: 'Hulu', per: 10, url: 'hulu://', stream: true},
    disney: {name: 'Disney+', per: 10, url: 'https://www.disneyplus.com', stream: true}, prime: {name: 'Prime Video', per: 10, url: 'aiv://', stream: true},
    hbomax: {name: 'HBO Max', per: 10, url: 'https://play.hbomax.com', stream: true}, peacock: {name: 'Peacock', per: 10, url: 'peacock://', stream: true},
    paramount: {name: 'Paramount+', per: 10, url: 'https://www.paramountplus.com', stream: true}, appletv: {name: 'Apple TV', per: 10, url: 'https://tv.apple.com', stream: true}},
};

/* ---------- topics: ids must match the tracker's app.js ---------- */
export const slug = s => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export function buildTopics(outline) {
  const out = new Map();
  for (const s of outline) for (const [subject, text] of s.subjects) {
    const sid = s.id + '.' + slug(subject);
    for (const line of text.trim().split('\n')) {
      const name = line.slice(0, line.indexOf(':')).trim();
      out.set(sid + '.' + slug(name), {id: sid + '.' + slug(name), name, about: line.slice(line.indexOf(':') + 1), subject, sid, section: s.id, sectionName: s.short});
    }
  }
  return out;
}

/* ---------- question packs ---------- */
const text = (v, n = 1) => typeof v === 'string' && v.trim().length >= n;
// Returns a list of problems; an empty list means the pack can be used.
export function validatePack(pack, topics) {
  const bad = [], ids = new Set(), stems = new Set(), pids = new Set();
  if (!pack || pack.schema !== 1) return ['Not a Scroll Toll question pack (schema 1).'];
  if (!text(pack.id)) bad.push('The pack has no id.');
  if (!Array.isArray(pack.questions) || !pack.questions.length) return [...bad, 'The pack has no questions.'];
  for (const p of pack.passages || []) {
    if (!text(p.id) || pids.has(p.id)) bad.push(`Passage ${p.id}: missing or repeated id.`);
    if (!text(p.text, 200)) bad.push(`Passage ${p.id}: too short.`);
    pids.add(p.id);
  }
  for (const q of pack.questions) {
    const e = m => bad.push(`${q?.id || 'Question without id'}: ${m}`);
    if (!q || !text(q.id)) { e('missing id.'); continue; }
    if (ids.has(q.id)) e('repeated id.');
    ids.add(q.id);
    if (!topics.has(q.t)) e(`unknown topic "${q.t}".`);
    if (!Number.isInteger(q.d) || q.d < 1 || q.d > 5) e('difficulty must be 1 to 5.');
    if (!text(q.q, 15)) e('question text missing or too short.');
    const key = (q.p || '') + '|' + String(q.q).toLowerCase().replace(/\W+/g, ' ').trim();
    if (stems.has(key)) e('same question text as another item.');
    stems.add(key);
    if (!Array.isArray(q.c) || q.c.length !== 4 || !q.c.every(x => text(x))) e('needs exactly four choices.');
    else if (new Set(q.c.map(x => x.trim().toLowerCase())).size !== 4) e('two choices are the same.');
    if (!Number.isInteger(q.a) || q.a < 0 || q.a > 3) e('needs one correct answer (0 to 3).');
    if (!Array.isArray(q.w) || q.w.length !== 4 || !q.w.every((x, i) => i === q.a || text(x, 10))) e('needs a reason for each wrong choice.');
    if (!text(q.x, 20)) e('explanation missing or too short.');
    // choices are shuffled on screen, so text must never point at a letter
    if ([q.x, ...(Array.isArray(q.w) ? q.w : [])].some(s => /\b(choice|option|answer) [A-D]\b/.test(String(s)))) e('explanation refers to a choice by letter.');
    if (q.p != null && !pids.has(q.p)) e(`unknown passage "${q.p}".`);
  }
  return bad;
}

// Question packs, in the order they are loaded
export const PACKS = ['core-1', 'cp', 'bb', 'ps', 'sets', 'cars'];

export class Bank {
  constructor(topics, packs = []) { this.topics = topics; this.questions = new Map(); this.passages = new Map(); packs.forEach(p => this.add(p)); }
  // Later packs replace questions that have the same id, which is how corrections ship.
  add(pack) {
    const bad = validatePack(pack, this.topics);
    if (bad.length) throw new Error(bad.slice(0, 5).join('\n') + (bad.length > 5 ? `\n…and ${bad.length - 5} more` : ''));
    for (const p of pack.passages || []) this.passages.set(p.id, p);
    for (const q of pack.questions) this.questions.set(q.id, q);
    return pack.questions.length;
  }
}

/* ---------- replay ---------- */
export const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const addDays = (t, n) => { const d = new Date(t); d.setDate(d.getDate() + n); return d.getTime(); };
export const midnightAfter = t => { const d = new Date(t); d.setHours(24, 0, 0, 0); return d.getTime(); };

// Spaced repetition for one question. r = {due, iv (days), ease, reps, lapses, seen}
export function schedule(r, ok, slow, t) {
  r = r ? {...r} : {due: 0, iv: 0, ease: 2.3, reps: 0, lapses: 0, seen: 0};
  const early = r.seen && t < r.due;
  r.seen = t;
  if (!ok) return {...r, due: t + 10 * MIN, iv: 0, reps: 0, lapses: r.lapses + 1, ease: Math.max(1.3, r.ease - 0.2)};
  if (early) return r; // answering before it is due proves little: keep the schedule
  r.reps++;
  if (r.reps === 1) r.iv = r.lapses ? 1 : slow ? 2 : 4;
  else r.iv = Math.min(180, Math.max(r.iv + 1, Math.round(r.iv * (slow ? 1.4 : r.ease))));
  if (!slow) r.ease = Math.min(2.8, r.ease + 0.05);
  r.due = addDays(t, r.iv);
  return r;
}

export function replay(events) {
  const S = {settings: {...DEFAULTS}, answers: [], reviews: new Map(), flags: new Set(), notes: new Map(), reports: new Map(), lots: [], spends: new Map(), earnedByDay: {}, until: {}, opened: [], pending: null, lastShow: null, recentShown: []};
  for (const e of [...events].sort((a, b) => a.t - b.t || (a.n || 0) - (b.n || 0))) {
    if (e.k === 'set') S.settings = {...S.settings, ...e.v};
    else if (e.k === 'show') { S.pending = S.lastShow = e; S.recentShown.push(e.q); }
    else if (e.k === 'ans') {
      S.answers.push(e);
      if (S.pending && S.pending.id === e.show) S.pending = null;
      S.reviews.set(e.q, schedule(S.reviews.get(e.q), e.ok, e.sec > (e.p ? 240 : 120), e.t));
    }
    else if (e.k === 'earn') { S.lots.push({left: e.s, exp: e.exp, id: e.id}); const d = dayKey(e.t); S.earnedByDay[d] = (S.earnedByDay[d] || 0) + e.s; }
    else if (e.k === 'keep') { for (const l of S.lots) if (l.exp > e.t) l.exp = null; }
    else if (e.k === 'spend') {
      let need = e.s; const used = [];
      for (const l of live(S.lots, e.t)) { const x = Math.min(l.left, need); if (x > 0) { l.left -= x; need -= x; used.push([l, x]); } }
      S.spends.set(e.id, used);
      if (e.app) { S.until[e.app] = e.until; S.opened.push(e); }
    }
    else if (e.k === 'refund') { // goes back into the minutes it came from, so it keeps their expiry
      let back = e.s;
      for (const u of (S.spends.get(e.spend) || []).slice().reverse()) { const x = Math.min(u[1], back); u[0].left += x; u[1] -= x; back -= x; }
      if (e.app) { S.until[e.app] = e.t; S.opened = S.opened.filter(o => o.app !== e.app); } // settled: a later lock must not pay these back again
    }
    else if (e.k === 'flag') e.on ? S.flags.add(e.q) : S.flags.delete(e.q);
    else if (e.k === 'note') e.text ? S.notes.set(e.q, e.text) : S.notes.delete(e.q);
    else if (e.k === 'report') { e.on ? S.reports.set(e.q, e.text || '') : S.reports.delete(e.q); if (e.on && S.pending?.q === e.q) S.pending = null; }
  }
  return S;
}
// Unexpired minutes, soonest to lapse first.
const live = (lots, t) => lots.filter(l => l.left > 0 && (l.exp == null || l.exp > t)).sort((a, b) => (a.exp ?? Infinity) - (b.exp ?? Infinity));
export const balance = (S, t) => live(S.lots, t).reduce((a, l) => a + l.left, 0);

/* ---------- topic statistics ---------- */
// Recent answers count more (half weight after 45 days) and every topic starts from three imaginary answers at 60%,
// so a single miss does not mark a topic as weak.
// priors: {topic: {n, acc}} from the tracker. They act as at most 8 extra answers, so new results here soon outweigh them.
export function topicStats(S, bank, now, priors = {}) {
  const M = new Map();
  for (const a of S.answers) {
    const t = a.topic || bank.questions.get(a.q)?.t; if (!t) continue;
    const m = M.get(t) || {n: 0, c: 0, wn: 0, wc: 0, sec: 0, last: 0}, w = Math.pow(0.5, Math.max(0, now - a.t) / (45 * DAY));
    m.n++; m.wn += w; m.sec += a.sec; m.last = a.t; if (a.ok) { m.c++; m.wc += w; }
    M.set(t, m);
  }
  for (const t in priors) if (bank.topics.has(t) && !M.has(t)) M.set(t, {n: 0, c: 0, wn: 0, wc: 0, sec: 0, last: 0});
  for (const [t, m] of M) {
    const p = priors[t], k = p ? Math.min(8, p.n / 2) : 0, seen = m.n + k;
    m.seen = seen; m.acc = (m.wc + 1.8 + k * (p?.acc || 0)) / (m.wn + 3 + k);
    m.level = seen < 3 ? 'new' : m.acc < 0.6 ? 'weak' : seen >= 8 && m.acc >= 0.8 ? 'mastered' : 'developing';
    m.mastery = m.acc * Math.min(1, m.n / 8);
    m.avgSec = m.n ? m.sec / m.n : null;
  }
  return M;
}

// Topics to work on, weakest first: everything under 60%, and up to ten of the lowest under 75%, so there is always something to aim at.
export function weakest(stats) {
  return [...stats].filter(([, m]) => m.seen >= 3 && m.acc < 0.75).sort((a, b) => a[1].acc - b[1].acc).filter(([, m], i) => m.acc < 0.6 || i < 10).map(([t]) => t);
}

/* ---------- choosing the next question ---------- */
const weighted = (items, weight, rand) => {
  const w = items.map(weight), sum = w.reduce((a, b) => a + b, 0); let r = rand() * sum;
  for (let i = 0; i < items.length; i++) { r -= w[i]; if (r < 0) return items[i]; }
  return items[items.length - 1];
};
export function selectQuestion(S, bank, now, rand = Math.random, priors = {}, focus = false) {
  const st = S.settings, stats = topicStats(S, bank, now, priors), low = new Set(weakest(stats)), topicOf = id => bank.questions.get(id)?.t;
  let all = [...bank.questions.values()].filter(q => {
    const t = bank.topics.get(q.t);
    return !S.reports.has(q.id) && q.d >= st.minDiff && q.d <= st.maxDiff && !st.offSubjects.includes(t.sid) && (st.cars || t.section !== 'cars');
  });
  // weak-topic practice: standalone questions on the weakest topics only
  if (focus) all = all.filter(q => !q.p && low.has(q.t));
  const deck = st.source === 'deck' && bank.deck?.ids.size ? bank.deck : null;
  if (deck) {
    const lastId = S.recentShown.at(-1), open = q => q.id !== lastId && (S.reviews.get(q.id)?.due ?? 0) <= now;
    const mine = all.filter(q => deck.ids.has(q.id)), backup = all.filter(q => !q.p && !deck.ids.has(q.id) && deck.topics.has(q.t) && open(q));
    all = mine.some(open) ? mine : backup.length ? backup : mine.length ? mine : all;
  }
  if (!all.length) return null;
  // a passage stays until its questions are done, as on the exam, unless it was put aside for two hours
  const from = S.lastShow && now - S.lastShow.t < 120 * MIN ? bank.questions.get(S.lastShow.q)?.p : null;
  if (from && !focus) { const q = all.find(q => q.p === from && !S.reviews.has(q.id)); if (q) return {q, why: 'passage'}; }
  // variety: not the question just shown, and no topic three times in a row (dropped only if nothing else is left)
  const last = S.recentShown.slice(-2), stuck = last.length === 2 && topicOf(last[0]) === topicOf(last[1]) ? topicOf(last[0]) : null;
  let pool = all.filter(q => q.id !== last.at(-1) && q.t !== stuck);
  if (!pool.some(q => (S.reviews.get(q.id)?.due ?? 0) <= now)) pool = all.filter(q => q.id !== last.at(-1));
  if (!pool.length) pool = all;

  const B = {weak: [], due: [], fresh: [], mastered: []};
  for (const q of pool) {
    const r = S.reviews.get(q.id), lv = stats.get(q.t)?.level || 'new';
    if (r) { if (r.due <= now) B.due.push(q); else if (lv === 'mastered' && now - r.seen > 14 * DAY) B.mastered.push(q); }
    else (low.has(q.t) ? B.weak : lv === 'mastered' ? B.mastered : B.fresh).push(q);
  }
  const kinds = Object.keys(B).filter(k => B[k].length && st.mix[k] > 0);
  if (!kinds.length) { // nothing new and nothing due: the one seen longest ago
    const seen = q => S.reviews.get(q.id)?.seen || 0;
    return {q: pool.reduce((a, b) => seen(b) < seen(a) ? b : a), why: 'extra'};
  }
  const why = weighted(kinds, k => st.mix[k], rand), byTopic = new Map();
  for (const q of B[why]) byTopic.set(q.t, [...(byTopic.get(q.t) || []), q]);
  // spread across sections: each recent question from a section makes that section less likely
  const recentSec = S.recentShown.slice(-8).map(id => bank.topics.get(topicOf(id))?.section);
  const topic = weighted([...byTopic.keys()], t => {
    const m = stats.get(t), sec = bank.topics.get(t).section;
    return (why === 'weak' ? 1.2 - m.acc : 1) / (1 + recentSec.filter(s => s === sec).length);
  }, rand);
  const qs = byTopic.get(topic);
  if (why === 'due') return {q: qs.reduce((a, b) => S.reviews.get(b.id).due < S.reviews.get(a.id).due ? b : a), why};
  const acc = stats.get(topic)?.acc ?? 0.6, want = acc < 0.5 ? 2 : acc < 0.75 ? 3 : 4;
  const best = Math.min(...qs.map(q => Math.abs(q.d - want)));
  const close = qs.filter(q => Math.abs(q.d - want) === best);
  return {q: close[Math.floor(rand() * close.length)], why};
}

/* ---------- rewards ---------- */
export function reward(S, app, now) {
  const st = S.settings, L = st.ladder, today = dayKey(now);
  let run = 1; for (let i = S.answers.length - 1; i >= 0 && S.answers[i].ok && dayKey(S.answers[i].t) === today; i--) run++;
  const step = (run - 1) % L.length, base = L[step] - (step ? L[step - 1] : 0), per = st.apps[app]?.per;
  const want = Math.max(0, Math.round(base * (per && L[0] ? per / L[0] : 1) * 60));
  const capLeft = st.dailyCap ? Math.max(0, st.dailyCap * 60 - (S.earnedByDay[today] || 0)) : Infinity;
  const room = Math.max(0, st.maxBalance * 60 - balance(S, now)), s = Math.min(want, capLeft, room);
  return {s, run, want, limit: s < want ? (capLeft <= room ? 'daily' : 'balance') : null,
    exp: st.expiry === 'never' ? null : st.expiry === 'day' ? midnightAfter(now) : now + st.expiry * MIN};
}

/* ---------- the engine used by the app ---------- */
export class Engine {
  constructor(bank, events = [], {rand = Math.random, uid = () => crypto.randomUUID()} = {}) { Object.assign(this, {bank, rand, uid, priors: {}}); this.load(events); }
  load(events) { this.events = events; this.S = replay(events); }
  // Methods below return new events. The app stores them first, then calls load() again.
  ev(k, t, data) { return {id: this.uid(), k, t, ...data}; }

  // A question on screen stays until it is answered, so leaving and coming back never swaps it.
  next(now, {mode = 'practice', app = null, focus = false} = {}) {
    const p = this.S.pending;
    if (p && this.bank.questions.has(p.q)) return {view: this.view(p), events: []};
    const wait = this.waitMs(now); if (wait) return {wait, events: []};
    const pick = selectQuestion(this.S, this.bank, now, this.rand, this.priors, focus); if (!pick) return {empty: true, events: []};
    const ord = pick.q.card ? [] : [0, 1, 2, 3];
    // number lists stay in order but may run either way, so position gives nothing away
    if (pick.q.card || pick.q.keep === 2) {} // Roman-numeral choices have a fixed order
    else if (pick.q.keep) { if (this.rand() < 0.5) ord.reverse(); }
    else for (let i = 3; i > 0; i--) { const j = Math.floor(this.rand() * (i + 1)); [ord[i], ord[j]] = [ord[j], ord[i]]; }
    const e = this.ev('show', now, {q: pick.q.id, ord, m: mode, app, why: pick.why});
    return {view: this.view(e), events: [e]};
  }
  // Minutes earned under the old midnight rule carry over too, but only those still valid. The fixed id makes it happen once.
  keepOld(now) { return this.S.settings.expiry === 'never' && !this.events.some(e => e.k === 'keep') && this.S.lots.some(l => l.exp > now) ? [{id: 'keep-1', k: 'keep', t: now}] : []; }
  waitMs(now) { const a = this.S.answers.at(-1); return a && !a.ok && a.m === 'gate' ? Math.max(0, a.t + this.S.settings.wrongDelay * 1000 - now) : 0; }
  view(show) {
    const q = this.bank.questions.get(show.q), t = this.bank.topics.get(q.t);
    const set = q.p ? [...this.bank.questions.values()].filter(x => x.p === q.p) : null;
    return {show, skill: q.s, part: set && [set.indexOf(q) + 1, set.length], id: q.id, text: q.q, card: q.card ? q : null, mine: !!this.bank.deck?.ids.has(q.id), choices: show.ord.map(i => q.c[i]), passage: q.p ? this.bank.passages.get(q.p) : null,
      difficulty: q.d, topic: t, why: show.why, flagged: this.S.flags.has(q.id), note: this.S.notes.get(q.id) || ''};
  }
  // slot = position on screen, 0 to 3
  // For a fill-in-the-blank card there is no slot; the caller says whether the answer was right (right = true or false).
  submit(slot, sec, now, {app, right} = {}) {
    const p = this.S.pending; if (!p) throw new Error('There is no question to answer.');
    const card = this.bank.questions.get(p.q).card;
    if (card ? typeof right !== 'boolean' : !Number.isInteger(slot) || slot < 0 || slot > 3) throw new Error('Choose an answer first.');
    const q = this.bank.questions.get(p.q), pick = card ? null : p.ord[slot], ok = card ? right : pick === q.a, id = 'a-' + p.id;
    const events = [{id, k: 'ans', t: now, show: p.id, q: q.id, topic: q.t, p: !!q.p, d: q.d, ...(card ? {card: true} : {}), pick, ok, sec: Math.min(900, Math.max(1, Math.round(sec))), m: p.m}];
    let r = null;
    if (ok) { r = reward(this.S, app || p.app, now); if (r.s > 0) events.push({id: 'e-' + p.id, n: 1, k: 'earn', t: now, ans: id, s: r.s, exp: r.exp}); }
    return {ok, events, reward: r, correctSlot: p.ord.indexOf(q.a), slot, explain: q.x, card, reasons: p.ord.map(i => q.w[i])};
  }
  // Unlocking takes minutes out of the balance and runs on the clock. Unlocking again adds to the time left.
  until(app, now) { const u = this.S.until[app] || 0; return u > now ? u : 0; }
  unlock(app, seconds, now) {
    const s = Math.round(seconds); if (!(s > 0) || s > balance(this.S, now)) throw new Error('Not enough earned time.');
    return [this.ev('spend', now, {s, app, until: (this.until(app, now) || now) + s * 1000})];
  }
  // Locking early gives back the part of each unlock that is still ahead.
  lock(app, now) {
    if (!this.until(app, now)) return [];
    return this.S.opened.filter(e => e.app === app && e.until > now)
      .map((e, n) => this.ev('refund', now, {n, spend: e.id, app, s: Math.floor(Math.min(e.s, (e.until - now) / 1000))}));
  }
  // What the phone needs to remember: every app that is open now and when it closes.
  openApps(now) { return Object.fromEntries(Object.keys(this.S.until).filter(a => this.until(a, now)).map(a => [a, this.until(a, now)])); }
  // The weakest topics with their estimated accuracy, from answers here and results in the tracker.
  weak(now) { const m = topicStats(this.S, this.bank, now, this.priors); return weakest(m).map(t => ({...this.bank.topics.get(t), acc: m.get(t).acc})); }
  summary(now) {
    const S = this.S, today = dayKey(now), A = S.answers, td = A.filter(a => dayKey(a.t) === today), days = new Set(A.map(a => dayKey(a.t)));
    let streak = 0, d = days.has(today) ? now : addDays(now, -1); while (days.has(dayKey(d))) { streak++; d = addDays(d, -1); }
    let run = 0; for (let i = A.length - 1; i >= 0 && A[i].ok; i--) run++;
    return {today: td.length, todayCorrect: td.filter(a => a.ok).length, total: A.length, correct: A.filter(a => a.ok).length, streak, run,
      balance: balance(S, now), earnedToday: S.earnedByDay[today] || 0, due: [...S.reviews].filter(([q, r]) => r.due <= now && this.bank.questions.has(q) && !S.reports.has(q)).length};
  }
}
