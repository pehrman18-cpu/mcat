// Shares results with the MCAT Mastery Tracker through the user's own Google script (the tracker's existing sync).
// Sends one short text per day:  "x:<date>:<device>" = "code n c r|code n c r"
//   code = topic, n and c = first tries and how many were correct, r = repeat tries.
// Fill-in-the-blank cards are left out: they test recall, not exam questions.
// Only first tries count toward mastery, because spaced repetition would otherwise inflate it.
// The script has limited storage shared with the tracker, which is why this is so compact.
import {dayKey} from './engine.js'; import {unpack} from './deck.js';
const KEY = 'scroll-toll-sync', HOURS = 36e5;

export function topicCode(id) { let h = 2166136261; for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619); return (h >>> 0).toString(36).slice(-5); }
export function dayItems(S, dev) {
  const seen = new Set(), days = {};
  for (const a of S.answers) {
    if (a.card) continue; const first = !seen.has(a.q); seen.add(a.q); if (S.reports.has(a.q)) continue;
    const d = days[dayKey(a.t)] ||= {}, x = d[topicCode(a.topic)] ||= [0, 0, 0];
    if (first) { x[0]++; if (a.ok) x[1]++; } else x[2]++;
  }
  return Object.fromEntries(Object.entries(days).map(([d, m]) => [`x:${d}:${dev}`, Object.entries(m).map(([c, v]) => `${c} ${v.join(' ')}`).join('|')]));
}
// Accuracy per topic from UWorld, AAMC and other banks, weighted the way the tracker does it, blended with Anki retention.
export function priorsFrom(set, topics) {
  const P = {};
  for (const [k, r] of Object.entries(set)) if (k.startsWith('r:') && r && !r.s && topics.has(r.t) && ['uw', 'aamc', 'other'].includes(r.src) && r.n > 0) {
    const w = r.src === 'aamc' ? 2 : 1, p = P[r.t] ||= {n: 0, c: 0}; p.n += w * r.n; p.c += w * r.c;
  }
  for (const t in P) { const a = set['a:' + t]; P[t] = {n: P[t].n, acc: a && a.reviews >= 20 && a.ret != null ? 0.7 * P[t].c / P[t].n + 0.3 * a.ret : P[t].c / P[t].n}; }
  return P;
}
export const validUrl = u => /^https:\/\/script\.google\.com\/(?:a\/)?(?:[\w.-]+\/)*s\/[\w-]+\/exec$/.test(u);
export function readLink(text) {
  try { const m = String(text).match(/#connect=([\w-]+)/), j = JSON.parse(decodeURIComponent(escape(atob(m[1].replace(/-/g, '+').replace(/_/g, '/'))))); return validUrl(j.u) && j.k ? {url: j.u, key: j.k} : null; } catch { return null; }
}

export const load = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
const keep = c => localStorage.setItem(KEY, JSON.stringify(c));
export const disconnect = () => localStorage.removeItem(KEY);
export const connect = ({url, key}) => { const old = load(); keep({url, key, dev: old?.dev || 'st' + Math.random().toString(36).slice(2, 8), sent: {}, priors: old?.priors || {}, pulled: 0}); };

let busy = false;
// deck = {h, save(cards, h)}: fetches the Anki deck that the add-on stored in the script, if it changed.
export async function sync(E, {force = false, deck = null} = {}) {
  let c = load(); if (!c || busy) return c; busy = true;
  const call = async (q, body) => {
    const r = await fetch(c.url + q, body ? {method: 'POST', body: JSON.stringify({key: c.key, dev: c.dev, ...body})} : {}), t = await r.text();
    let j; try { j = JSON.parse(t); } catch { throw new Error('The Google script did not answer as expected. Check its link.'); }
    if (j.error) throw new Error(j.error); return j;
  };
  try {
    const now = dayItems(E.S, c.dev), set = Object.fromEntries(Object.entries(now).filter(([k, v]) => c.sent[k] !== v)), del = Object.keys(c.sent).filter(k => !(k in now));
    if (Object.keys(set).length || del.length) { await call('', {set, del}); c = {...load(), sent: now}; }
    if (force || Date.now() - c.pulled > 6 * HOURS) {
      const j = await call(`?key=${encodeURIComponent(c.key)}&action=pull&dev=${encodeURIComponent(c.dev)}&since=0`);
      c.priors = priorsFrom(Object.assign({}, ...(j.batches || []).map(b => b.set || {})), E.bank.topics); c.pulled = Date.now();
    }
    if (deck && (force || Date.now() - (c.deckAt || 0) > HOURS / 2)) {
      const q = a => call(`?key=${encodeURIComponent(c.key)}&action=${a}`); c.script = (await q('ping')).v || 0;
      if (c.script >= 5) { const j = await q('cards&h=' + encodeURIComponent(deck.h || '')); c.deckSeen = !!j.h; if (j.z) await deck.save(await unpack(j.z), j.h); }
      c.deckAt = Date.now();
    }
    c.err = ''; c.at = Date.now();
  } catch (e) { c.err = e instanceof TypeError ? 'Offline. It will try again later.' : e.message; }
  finally { busy = false; }
  if (load()) keep(c); // unless it was disconnected meanwhile
  E.priors = c.priors; return c;
}
