import {Engine, Bank, buildTopics, LETTERS, PACKS} from './engine.js';
import {passageHTML} from './figure.js';
import * as store from './store.js';
import {unlockLink, setupHTML, texts} from './shortcuts.js';
import * as tracker from './tracker.js';
import {setDeck, mergePacks, matches} from './deck.js';

const main = document.getElementById('main'), live = document.getElementById('live');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]);
const mins = s => Math.floor(s / 60), qs = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
let app = new URLSearchParams(location.search).get('app');
const channel = 'BroadcastChannel' in self ? new BroadcastChannel('scroll-toll') : null;
const SKILLS = ['', 'knowledge of concepts', 'reasoning and problem solving', 'research design', 'data and statistics'];
let focus = false, E, view = null, result = null, screen = 'home', busy = false, secs = 0, tick = 0, waitTimer;

// Time counts only while the question is visible.
const clock = () => { const now = performance.now(); if (tick) secs += (now - tick) / 1000; tick = document.visibilityState === 'visible' ? now : 0; };
const refresh = async () => E.load(await store.all());
const save = async events => { await store.append(events); await refresh(); if (events.length) channel?.postMessage('changed'); };
const say = t => { live.textContent = ''; setTimeout(() => { live.textContent = t; }, 50); };
const at = t => new Date(t).toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'}), here = () => new URL('./', location.href.split(/[?#]/)[0]).href;
const gate = () => app ? {mode: 'gate', app} : {mode: 'practice', focus};
const appName = () => E.S.settings.apps[app]?.name;
function fail(e) { console.error(e); main.innerHTML = `<h1>Something went wrong</h1><p>${esc(e.message)}</p><button class="btn" data-a="reload">Reload</button>`; }

function home() {
  clearTimeout(waitTimer); screen = 'home'; view = result = app = null; focus = false;
  const weak = E.weak(Date.now()), s = E.summary(Date.now()), st = E.S.settings, pct = s.today ? Math.round(100 * s.todayCorrect / s.today) : null;
  main.innerHTML = `<h1>Scroll Toll</h1>
  <p class="time">${mins(s.balance)}<small>min earned</small></p>
  <p class="mute">${s.balance ? st.expiry === 'day' ? 'Use them today: they expire at midnight.' : `Unused minutes carry over to the next day, up to ${st.maxBalance}.` : 'Answer a question to earn time.'}</p>
  <div class="goal" role="progressbar" aria-label="Daily question goal" aria-valuemin="0" aria-valuemax="${st.dailyGoal}" aria-valuenow="${Math.min(s.today, st.dailyGoal)}"><i style="width:${Math.min(100, 100 * s.today / st.dailyGoal)}%"></i></div>
  <p class="mute">${s.today} of ${qs(st.dailyGoal, 'question')} today</p>
  <dl><dt>Accuracy today</dt><dd>${pct == null ? '–' : pct + '%'}</dd><dt>Correct in a row</dt><dd>${s.run}</dd><dt>Study streak</dt><dd>${qs(s.streak, 'day')}</dd><dt>Ready to review</dt><dd>${s.due}</dd><dt>Answered in total</dt><dd>${s.total}</dd></dl>
  <button class="btn" data-a="next">${E.S.pending ? 'Continue question' : 'Answer a question'}</button>
  <p class="src"><button class="link" data-a="deck">Questions: ${st.source === 'deck' && E.bank.deck.ids.size ? 'my UWorld deck' : 'all topics'}</button></p>
  <h2 class="gap">Weakest topics</h2>${weak.length ? `<dl>${weak.slice(0, 3).map(t => `<dt>${esc(t.name)}<small>${esc(t.subject)}</small></dt><dd>${Math.round(t.acc * 100)}%</dd>`).join('')}</dl>${E.S.pending ? '' : '<button class="btn alt" data-a="weak">Practice weak topics</button>'}`
    : `<p class="mute">${tracker.load() ? 'None found yet. They appear after a few answers on a topic, here or in your tracker.' : 'They appear after a few answers on a topic. Connect your tracker to use your UWorld and AAMC results.'}</p>`}
  <h2 class="gap">Your apps</h2>${appList(st.apps, false)}<details${Object.keys(E.openApps(Date.now())).some(k => st.apps[k]?.stream) ? ' open' : ''}><summary>Streaming</summary>${appList(st.apps, true)}</details>
  <p><button class="link" data-a="setup">Set up Shortcuts</button></p><p><button class="link" data-a="link">${tracker.load() ? 'Tracker connection' : 'Connect to MCAT tracker'}</button></p>`;
}
const appList = (apps, stream) => `<ul class="apps">${Object.entries(apps).filter(([, a]) => !!a.stream === stream).map(([k, a]) => { const u = E.until(k, Date.now());
    return `<li><span>${esc(a.name)}<small>${u ? `Open until ${at(u)}` : `${a.per} min per correct answer`}</small></span><button class="link" data-a="app" data-app="${esc(k)}">${u ? 'Manage' : 'Use time'}<span class="sr"> for ${esc(a.name)}</span></button></li>`; }).join('')}</ul>`;
// Results go to the tracker; its UWorld, AAMC and Anki results steer which topics come up.
function linkScreen(msg = '', found = null) {
  screen = 'link'; const c = tracker.load(), n = Object.keys(c?.priors || {}).length;
  main.innerHTML = `${bar()}<h2 class="big">MCAT tracker</h2>${msg ? `<p role="alert">${esc(msg)}</p>` : ''}
  ${found ? `<p>Connect Scroll Toll to your tracker? It will send your daily results by topic to your Google script and read your UWorld, AAMC and Anki results from it.</p><button class="btn" data-a="accept">Connect</button>`
    : c ? `<p>${c.err ? `<b>Not synced.</b> ${esc(c.err)}` : c.at ? `Connected. Last synced at ${at(c.at)}.` : 'Connected.'}</p><p class="mute">${n ? `Your tracker has question results on ${qs(n, 'topic')}. Weak ones will come up more often here.` : 'No UWorld or AAMC results found in your tracker yet.'}</p><button class="btn" data-a="syncNow">Sync now</button><button class="btn alt" data-a="unlink">Disconnect</button>`
    : `<ol class="setup"><li>Open your MCAT tracker and tap Settings.</li><li>Under <b>Scroll Toll</b>, tap <b>Copy connection link</b>.</li><li>Paste it here.</li></ol><label for="cl">Connection link</label><textarea id="cl" autocapitalize="off" spellcheck="false"></textarea><button class="btn" data-a="useLink">Continue</button><p class="mute gap">If the tracker asks you to connect Google Calendar first, do that. Both apps share that Google script. Keep the link private: it contains your secret phrase.</p>`}`;
  scrollTo(0, 0);
}
let found = null, syncT; const syncSoon = () => { clearTimeout(syncT); syncT = setTimeout(() => sync(), 1500); };
// The user's deck: written questions from a file, and the cards themselves from Anki through the Google script.
let pack = null, cards = null;
const useDeck = async () => { setDeck(E.bank, pack, cards?.cards || null, E.S.pending?.q); if (E.bank.deck.ids.size && !E.events.some(e => e.k === 'set' && e.v.source)) await save([E.ev('set', Date.now(), {v: {source: 'deck'}})]); };
const sync = force => tracker.sync(E, {force, deck: {h: cards?.h, save: async (list, h) => { cards = {h, cards: list, at: Date.now()}; await store.setPrivate('cards', cards); await useDeck(); if (screen === 'home' && !busy) home(); }}});
function deckScreen(msg = '') {
  screen = 'deck'; const d = E.bank.deck, on = E.S.settings.source === 'deck' && d.ids.size, c = tracker.load();
  const opt = (v, name, note) => `<label class="opt"><input type="radio" name="src" value="${v}"${(v === 'deck') === !!on ? ' checked' : ''}${v === 'deck' && !d.ids.size ? ' disabled' : ''}><b></b><span>${name}<small>${note}</small></span></label>`;
  main.innerHTML = `${bar()}<h2 class="big">Question source</h2>${msg ? `<p role="alert">${esc(msg)}</p>` : ''}
  <fieldset><legend class="sr">Question source</legend>${opt('deck', 'My UWorld deck', d.ids.size ? 'When none are new or due, other questions on the same topics fill in.' : 'Add the question file first.')}${opt('all', 'All questions', 'Every topic, passages and CARS included.')}</fieldset>
  <dl><dt>Exam-style questions<small>Written from your deck</small></dt><dd>${d.written}</dd><dt>Quick cards<small>Fill in the blank, for cards without an exam-style question yet</small></dt><dd>${d.quick}</dd>${d.waiting ? `<dt>Not usable yet<small>Cards with pictures or typeset equations</small></dt><dd>${d.waiting}</dd>` : ''}</dl>
  <label class="btn alt file">Add question file<input type="file" id="pf" accept=".json,application/json"></label>
  <h2 class="gap">Anki sync</h2><p class="mute">${!c ? 'Not set up. Connect your MCAT tracker first.' : cards ? `${qs(cards.cards.length, 'card')} from Anki, last changed here ${new Date(cards.at).toLocaleDateString()}. New cards arrive after Anki has been open on your Mac.` : c.script && c.script < 5 ? 'Your Google script needs the new version before it can hold your deck.' : c.script ? 'Waiting for Anki to send your deck.' : 'Not checked yet.'}${c?.err ? ` ${esc(c.err)}` : ''}</p>${c ? '<button class="btn alt" data-a="syncDeck">Sync now</button>' : '<button class="btn alt" data-a="link">Connect to MCAT tracker</button>'}`;
  scrollTo(0, 0);
}
async function addFile(f) {
  try { const p = JSON.parse(await f.text()), next = mergePacks(pack, p), old = pack; try { pack = next; await useDeck(); } catch (e) { pack = old; await useDeck(); throw e; } await store.setPrivate('pack', pack); deckScreen(`Added ${qs(p.questions.length, 'question')}.`); }
  catch (e) { console.warn(e); deckScreen('That file could not be used. Choose the Scroll Toll question file.'); }
}
// Spend minutes on one app, or manage it while it is open.
async function appScreen(k) {
  await refresh(); app = k; screen = 'app'; view = result = null;
  const a = E.S.settings.apps[k], now = Date.now(), u = E.until(k, now), left = mins(E.summary(now).balance); if (!a) return home();
  const sizes = [...new Set([...(a.sizes || [5, 10, 15]), left].filter(m => m <= left && m > 0))].sort((x, y) => x - y);
  main.innerHTML = `${bar()}<h2 class="big">${u ? `${esc(a.name)} is open until ${at(u)}` : `Open ${esc(a.name)}`}</h2>
  ${u ? `<p class="mute">The clock keeps running if you leave ${esc(a.name)}. Lock it to keep unused minutes.</p><button class="btn" data-a="again">Go to ${esc(a.name)}</button><button class="btn alt" data-a="lock">Lock now</button>` : ''}
  ${left ? `<fieldset class="sizes"><legend>${u ? 'Add time' : 'How long?'}</legend>${sizes.map(m => `<button class="btn${u ? ' alt' : ''}" data-a="unlock" data-min="${m}">${m} min</button>`).join('')}</fieldset>` : u ? '' : '<p>You have no earned time.</p>'}
  <button class="btn${left || u ? ' alt' : ''}" data-a="next">Answer a question</button>
  ${u ? '<p class="mute gap">Did it say the file does not exist, or send you back here? The shortcuts are not set up yet. Tap Lock now to keep your minutes. <button class="link" data-a="setup">Check setup</button></p>' : ''}`;
  scrollTo(0, 0);
}
// Hands over to the Toll Unlock shortcut, which remembers the closing time, starts a timer and opens the app.
function launch(openApps, min, open) { const link = unlockLink(openApps, min, open); document.documentElement.dataset.link = link; location.href = link; }
const goTo = k => { const now = Date.now(); launch(E.openApps(now), Math.max(1, Math.round((E.until(k, now) - now) / 6e4)), E.S.settings.apps[k].url); };
function setup() { screen = 'setup'; main.innerHTML = `${bar()}${setupHTML(E.S.settings.apps, here())}`; scrollTo(0, 0); }
const bar = () => `<div class="bar"><button class="link" data-a="home">Done</button><span class="mute">${mins(E.summary(Date.now()).balance)} min earned</span></div>`;

async function next() {
  await refresh(); const r = E.next(Date.now(), gate());
  if (r.wait) return waiting(r.wait);
  if (r.empty) { screen = 'empty'; main.innerHTML = `${bar()}${focus ? '<h2>No weak topics left to practice</h2><p>Answer some general questions to keep the list up to date.</p>' : '<h2>No questions match your settings</h2><p>Turn a subject back on or widen the difficulty range.</p>'}`; return; }
  await save(r.events); const same = view?.show.id === r.view.show.id && !result;
  if (!same) { secs = 0; tick = 0; clock(); }
  view = r.view; result = null; question(); scrollTo(0, 0);
}
function waiting(ms) {
  screen = 'wait'; const end = Date.now() + ms;
  main.innerHTML = `${bar()}<h2>Next question in <span id="left"></span></h2><p class="mute">Take a moment with the last explanation.</p>`;
  (function step() { const l = Math.ceil((end - Date.now()) / 1000); if (l <= 0) return act('next'); document.getElementById('left').textContent = l + ' s'; waitTimer = setTimeout(step, 250); })();
}
const head = () => `${bar()}<p class="meta">${esc(view.topic.subject)}: ${esc(view.topic.name)}<br>${view.part ? `Passage question ${view.part[0]} of ${view.part[1]}` : view.card ? 'Quick card' : 'Standalone question'}${view.card ? '' : `, difficulty ${view.difficulty} of 5`}${view.mine ? '<br>From your UWorld deck' : ''}${view.skill ? `<br>Tests ${SKILLS[view.skill]}` : ''}</p>
  ${view.passage ? passageBox() : ''}`;
// Study passages use invented data, so nobody should cite them as findings.
const passageBox = () => `<article class="passage" aria-label="Passage">${passageHTML(view.passage)}${view.topic.section !== 'cars' ? '<p class="mute"><small>Written for practice. The data are invented.</small></p>' : ''}</article>`;
function question() {
  screen = 'question';
  if (view.card) { main.innerHTML = `${appName() ? `<p class="mute">Answer correctly to earn time for ${esc(appName())}.</p>` : ''}${head()}
  <form id="f"><label class="stem" for="ty">${esc(view.text)}</label><p></p><input type="text" id="ty" autocapitalize="off" autocorrect="off" autocomplete="off" spellcheck="false" placeholder="Fill in the blank">
  <div class="foot"><button class="btn" id="go">Check answer</button></div></form>`; return; }
  main.innerHTML = `${appName() ? `<p class="mute">Answer correctly to earn time for ${esc(appName())}.</p>` : ''}${head()}
  <form id="f"><fieldset><legend class="stem">${esc(view.text)}</legend>${view.choices.map((c, i) => `<label class="opt"><input type="radio" name="c" value="${i}"><b>${LETTERS[i]}</b><span>${esc(c)}</span></label>`).join('')}</fieldset>
  <div class="foot"><button class="btn" id="go" disabled>Submit answer</button></div></form>`;
}
// Not a clear match: show both answers and let the user judge.
function judge(typed) {
  screen = 'judge'; main.innerHTML = `${bar()}<h2 class="big" tabindex="-1" id="rh">Was yours right?</h2><p class="stem">${esc(view.text)}</p>
  <dl><dt>Card's answer</dt><dd>${esc(view.card.ans.join('; '))}</dd><dt>Yours</dt><dd>${typed ? esc(typed) : 'Blank'}</dd></dl>
  <div class="two"><button class="btn alt" data-a="missed">I missed it</button><button class="btn" data-a="hadIt"${typed ? '' : ' disabled'}>I had it right</button></div>`;
  scrollTo(0, 0); document.getElementById('rh').focus({preventScroll: true});
}
function answered() {
  screen = 'answered'; const r = result, rw = r.reward;
  const earned = !r.ok ? 'No time earned. This one will come back for review.' : rw.s ? `+${rw.s / 60} min${rw.run > 1 ? `, ${rw.run} correct in a row` : ''}${rw.limit ? `. ${rw.limit === 'daily' ? 'You reached today\'s earning limit' : 'Your balance is full'}` : ''}.`
    : rw.limit === 'daily' ? 'You already reached today\'s earning limit.' : 'Your balance is full, so no time was added.';
  main.innerHTML = `${bar()}<section class="result ${r.ok ? 'yes' : 'no'}"><h2 tabindex="-1" id="rh">${r.ok ? 'Correct' : 'Not quite'}</h2><p>${earned}</p><p>${esc(r.explain)}</p></section>
  ${view.passage ? `<details><summary>Show passage</summary>${passageBox()}</details>` : ''}
  ${view.card ? `<p class="stem">${esc(view.card.full)}</p>` : `<p class="stem">${esc(view.text)}</p>`}<fieldset>${view.choices.map((c, i) => { const g = i === r.correctSlot, m = i === r.slot && !g;
    return `<div class="opt done ${g ? 'good' : m ? 'miss' : ''}"><b>${LETTERS[i]}</b><div>${g ? `<em>Correct answer${i === r.slot ? ', your choice' : ''}</em><br>` : m ? '<em>Your choice</em><br>' : ''}${esc(c)}${r.reasons[i] ? `<small>${esc(r.reasons[i])}</small>` : ''}</div></div>`; }).join('')}</fieldset>
  <div class="tools"><button class="link" data-a="flag" aria-pressed="${view.flagged}">${view.flagged ? 'Remove flag' : 'Flag as difficult'}</button><button class="link" data-a="note">${view.note ? 'Edit note' : 'Add note'}</button><button class="link" data-a="report">Report an error</button></div><div id="extra"></div>
  <div class="foot">${appName() && mins(E.summary(Date.now()).balance) ? `<div class="two"><button class="btn alt" data-a="next">Next question</button><button class="btn" data-a="app" data-app="${esc(app)}">Open ${esc(appName())}</button></div>` : '<button class="btn" data-a="next">Next question</button>'}</div>`;
  scrollTo(0, 0); document.getElementById('rh').focus({preventScroll: true});
}
async function submit(right) {
  let slot = -1;
  if (view.card) { if (right === undefined) { const typed = document.getElementById('ty').value.trim(); if (!matches(typed, view.card.ans)) return judge(typed); right = true; } }
  else { slot = Number(new FormData(document.getElementById('f')).get('c') ?? -1); if (slot < 0) return; }
  clock(); await refresh();
  if (E.S.pending?.id !== view.show.id) { view = null; await next(); return say('That question was already answered in another tab.'); }
  const r = E.submit(slot, secs, Date.now(), {app, right});
  try { await save(r.events); } catch (e) { if (e?.name !== 'ConstraintError') throw e; view = null; return next(); }
  result = r; answered(); syncSoon();
}
const actions = {
  home, next, setup, hadIt: () => submit(true), missed: () => submit(false), deck: () => deckScreen(), async syncDeck() { await sync(true); deckScreen(); }, weak() { focus = true; return next(); }, app: el => appScreen(el.dataset.app),
  async unlock(el) { const k = app; await refresh(); await save(E.unlock(k, Number(el.dataset.min) * 60, Date.now())); await appScreen(k); goTo(k); },
  async again() { await refresh(); if (E.until(app, Date.now())) goTo(app); else await appScreen(app); },
  async lock() { const k = app; await refresh(); await save(E.lock(k, Date.now())); await appScreen(k); launch(E.openApps(Date.now()), 0, ''); },
  link: () => linkScreen(), useLink() { found = tracker.readLink(document.getElementById('cl').value); linkScreen(found ? '' : 'That is not a Scroll Toll connection link. Copy it again from the tracker.', found); },
  async accept() { tracker.connect(found); found = null; linkScreen('Syncing…'); await sync(true); linkScreen(); }, async syncNow() { await sync(true); linkScreen(); },
  unlink() { tracker.disconnect(); E.priors = {}; linkScreen('Disconnected. Results already sent stay in your tracker.'); },
  test() { const [k, a] = Object.entries(E.S.settings.apps)[0], now = Date.now(); launch({[k]: now + 6e4, ...E.openApps(now)}, 1, a.url); },
  async copy(el) { await navigator.clipboard.writeText(texts(here(), E.S.settings.apps)[el.dataset.t]); el.textContent = 'Copied'; setTimeout(() => { el.textContent = 'Copy'; }, 1500); }, reload: () => location.reload(),
  async flag() { const on = !view.flagged; await save([E.ev('flag', Date.now(), {q: view.id, on})]); view.flagged = on; const b = main.querySelector('[data-a=flag]'); b.textContent = on ? 'Remove flag' : 'Flag as difficult'; b.setAttribute('aria-pressed', on); },
  note() { document.getElementById('extra').innerHTML = `<label for="nt">Your note</label><textarea id="nt">${esc(view.note)}</textarea><button class="link" data-a="saveNote">Save note</button>`; document.getElementById('nt').focus(); },
  async saveNote() { const t = document.getElementById('nt').value.trim(); await save([E.ev('note', Date.now(), {q: view.id, text: t})]); view.note = t; document.getElementById('extra').innerHTML = ''; main.querySelector('[data-a=note]').textContent = t ? 'Edit note' : 'Add note'; say('Note saved'); },
  report() { document.getElementById('extra').innerHTML = `<label for="rt">What is wrong with this question?</label><textarea id="rt"></textarea><button class="link" data-a="sendReport">Remove it from my questions</button>`; document.getElementById('rt').focus(); },
  async sendReport() { await save([E.ev('report', Date.now(), {q: view.id, on: true, text: document.getElementById('rt').value.trim()})]); document.getElementById('extra').innerHTML = '<p class="mute">Removed. You won\'t see this question again.</p>'; main.querySelector('[data-a=report]').remove(); },
};
async function act(name, el) { if (busy) return; busy = true; clearTimeout(waitTimer); try { await (name === 'submit' ? submit() : actions[name](el)); } catch (e) { fail(e); } finally { busy = false; } }

main.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b) act(b.dataset.a, b); });
main.addEventListener('change', e => { if (e.target.name === 'c') document.getElementById('go').disabled = false;
  if (e.target.id === 'pf' && e.target.files[0]) addFile(e.target.files[0]);
  if (e.target.name === 'src') save([E.ev('set', Date.now(), {v: {source: e.target.value}})]).catch(fail); });
main.addEventListener('submit', e => { e.preventDefault(); act('submit'); });
document.addEventListener('visibilitychange', async () => { clock(); if (E && document.visibilityState === 'visible' && screen === 'home' && !busy) { await refresh(); if (screen === 'home') home(); } });
channel?.addEventListener('message', async () => { if (E && screen === 'home' && !busy) { await refresh(); if (screen === 'home') home(); } });

try {
  await store.open();
  const packs = await Promise.all(PACKS.map(p => fetch(`packs/${p}.json`).then(r => { if (!r.ok) throw new Error('The questions could not be loaded.'); return r.json(); })));
  E = new Engine(new Bank(buildTopics(window.OUTLINE), packs)); await refresh(); await save(E.keepOld(Date.now())).catch(e => { if (e?.name !== 'ConstraintError') throw e; });
  pack = await store.getPrivate('pack') || null; cards = await store.getPrivate('cards') || null; await useDeck();
  E.priors = tracker.load()?.priors || {}; found = tracker.readLink(location.hash);
  if (location.hash.startsWith('#connect')) history.replaceState(null, '', location.pathname); // keep the phrase out of the address bar and history
  addEventListener('hashchange', () => { if (location.hash.startsWith('#connect')) location.reload(); });
  if (found) linkScreen('', found);
  else if (appName()) { const n = Date.now(); if (E.until(app, n) || (!E.S.pending && mins(E.summary(n).balance))) await appScreen(app); else await act('next'); } else home();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  syncSoon(); addEventListener('online', syncSoon);
} catch (e) { fail(e); }
