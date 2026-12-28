// MCAT Mastery Tracker: Google Calendar feed for the Planner + sync between your devices. (script v5)
// 1) script.google.com > New project > replace everything with this file.
// 2) Set KEY to the same secret phrase you enter in the app (Planner > Google Calendar).
// 3) Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone. Copy the /exec URL into the app.
// Updating from v1 or v2: paste over the old code (keep your KEY), Save, then Deploy > Manage deployments > pencil > Version: New version > Deploy. The URL stays the same.
// Sync data is stored in this script's own properties (not your Drive): only the latest value of each item, so storage stays small.
// Deletions are remembered for 60 days. v2 history is converted automatically on first use.
// v5 also keeps a copy of the Anki deck you choose in the add-on (question_decks), for Scroll Toll. It is stored apart from the sync data.
// ?action=widget (no phrase) gives only your study streak and today's counts, for the Claude iPhone widget.
// It only shares event titles, times, colors and calendar names, and only with someone who has both the URL and the KEY.
const KEY = 'PUT-YOUR-SECRET-PHRASE-HERE';
const COLORS = {1:'#7986cb',2:'#33b679',3:'#8e24aa',4:'#e67c73',5:'#f6bf26',6:'#f4511e',7:'#039be5',8:'#616161',9:'#3f51b5',10:'#0b8043',11:'#d50000'};

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.action === 'widget') return out(widgetSummary());
  if (KEY.indexOf('PUT-YOUR') === 0 || p.key !== KEY) return out({error: 'Wrong secret phrase'});
  if (p.action === 'ping') return out({v: 5});
  if (p.action === 'cards') return out(getCards(p.h || ''));
  if (p.action === 'pull') return out(pull(p.dev || '', Number(p.since) || 0));
  const tz = Session.getScriptTimeZone();
  const start = Utilities.parseDate(p.start, tz, 'yyyy-MM-dd');
  const end = Utilities.parseDate(p.end, tz, 'yyyy-MM-dd');
  end.setDate(end.getDate() + 1);
  if (!(end > start) || end - start > 62 * 864e5) return out({error: 'Bad date range'});
  const events = [];
  CalendarApp.getAllCalendars().filter(function (c) { return c.isSelected() && !c.isHidden(); }).forEach(function (cal) {
    cal.getEvents(start, end).forEach(function (ev) {
      const allDay = ev.isAllDayEvent();
      const f = function (d) { return allDay ? Utilities.formatDate(d, tz, 'yyyy-MM-dd') : d.toISOString(); };
      events.push({
        id: ev.getId(), title: ev.getTitle(), allDay: allDay, cal: cal.getName(),
        start: f(allDay ? ev.getAllDayStartDate() : ev.getStartTime()),
        end: f(allDay ? ev.getAllDayEndDate() : ev.getEndTime()),
        color: COLORS[ev.getColor()] || cal.getColor()
      });
    });
  });
  events.sort(function (a, b) { return a.start < b.start ? -1 : a.start > b.start ? 1 : 0; });
  return out({events: events, tz: tz});
}

function doPost(e) {
  let body;
  try { body = JSON.parse(e.postData.contents); } catch (x) { return out({error: 'Bad request'}); }
  if (KEY.indexOf('PUT-YOUR') === 0 || body.key !== KEY) return out({error: 'Wrong secret phrase'});
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    if (body.cards) return out(putCards(body.cards));
    const props = PropertiesService.getScriptProperties();
    migrate(props);
    const ts = Math.max(Date.now(), Number(props.getProperty('meta:last') || 0) + 1), dev = body.dev || '', upd = {};
    Object.keys(body.set || {}).forEach(function (k) { upd['k:' + k] = JSON.stringify({v: body.set[k], ts: ts, dev: dev}); });
    (body.del || []).forEach(function (k) { upd['k:' + k] = JSON.stringify({del: 1, ts: ts, dev: dev}); });
    const big = Object.keys(upd).filter(function (k) { return upd[k].length > 8500; });
    if (big.length) return out({error: 'Item too large: ' + big[0]});
    upd['meta:last'] = String(ts);
    props.setProperties(upd);
    if (Math.random() < 0.05) prune(props);
    return out({ok: true, ts: ts});
  } catch (x) {
    return out({error: 'Sync storage full or unavailable: ' + x.message});
  } finally {
    lock.releaseLock();
  }
}

// The deck is one compressed text, cut into pieces that fit the size limit of a property.
function putCards(c) {
  const z = String(c.z || ''), h = String(c.h || ''), n = Math.ceil(z.length / 8000), up = PropertiesService.getUserProperties();
  if (!h || !z || z.length > 450000) return {error: 'The deck is too large to store.'};
  const old = JSON.parse(up.getProperty('cards') || '{"n":0}'), set = {cards: JSON.stringify({h: h, n: n})};
  for (let i = 0; i < n; i++) set['cards_' + i] = z.slice(i * 8000, (i + 1) * 8000);
  for (let i = n; i < old.n; i++) up.deleteProperty('cards_' + i);
  up.setProperties(set);
  return {ok: true, cards: h};
}
function getCards(have) {
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const all = PropertiesService.getUserProperties().getProperties();
    if (!all.cards) return {h: ''};
    const m = JSON.parse(all.cards); if (m.h === have) return {h: m.h};
    let z = ''; for (let i = 0; i < m.n; i++) z += all['cards_' + i] || '';
    return {h: m.h, z: z};
  } finally { lock.releaseLock(); }
}

// Returns everything changed after `since` that another device wrote, in the same shape v2 clients expect.
function pull(dev, since) {
  const props = PropertiesService.getScriptProperties();
  if (migrate(props)) since = 0;
  const all = props.getProperties(), set = {}, del = [];
  let now = since;
  Object.keys(all).forEach(function (k) {
    if (k.indexOf('k:') !== 0) return;
    let r; try { r = JSON.parse(all[k]); } catch (x) { return; }
    if (r.ts > now) now = r.ts;
    if (r.ts <= since || r.dev === dev) return;
    if (r.del) del.push(k.slice(2)); else set[k.slice(2)] = r.v;
  });
  return {batches: (Object.keys(set).length || del.length) ? [{dev: 'merged', ts: now, set: set, del: del}] : [], now: now};
}

// One-time: replay v2 change batches (b<ts>) into latest-value items, then remove them.
function migrate(props) {
  const all = props.getProperties(), heads = Object.keys(all).filter(function (k) { return /^b\d+$/.test(k); });
  if (!heads.length) return false;
  const batches = [];
  heads.forEach(function (h) {
    let s = '';
    for (let i = 0; i < Number(all[h]); i++) s += all[h + '_' + i] || '';
    try { batches.push(JSON.parse(s)); } catch (x) {}
  });
  batches.sort(function (a, b) { return a.ts - b.ts; });
  const latest = {};
  batches.forEach(function (b) {
    Object.keys(b.set || {}).forEach(function (k) { latest['k:' + k] = JSON.stringify({v: b.set[k], ts: b.ts, dev: b.dev}); });
    (b.del || []).forEach(function (k) { latest['k:' + k] = JSON.stringify({del: 1, ts: b.ts, dev: b.dev}); });
  });
  Object.keys(all).forEach(function (k) { if (/^b\d+(_\d+)?$/.test(k)) props.deleteProperty(k); });
  if (batches.length) latest['meta:last'] = String(Math.max(Number(all['meta:last'] || 0), batches[batches.length - 1].ts));
  props.setProperties(latest);
  return true;
}

// Forget deletions older than 60 days (live items are kept for good).
function prune(props) {
  const all = props.getProperties(), cut = Date.now() - 60 * 864e5;
  Object.keys(all).forEach(function (k) {
    if (k.indexOf('k:') !== 0) return;
    try { const r = JSON.parse(all[k]); if (r.del && r.ts < cut) props.deleteProperty(k); } catch (x) {}
  });
}

// Read-only summary for the widget: streak ("pulse"), today's counts and the last 28 days. Nothing else leaves.
function widgetSummary() {
  const tz = Session.getScriptTimeZone(), all = PropertiesService.getScriptProperties().getProperties();
  const day = function (ms) { return Utilities.formatDate(new Date(ms), tz, 'yyyy-MM-dd'); };
  const today = day(Date.now()), D = {}, g = {};
  const slot = function (d) { return D[d] || (D[d] = {q: 0, c: 0, jw: 0, rev: 0, nw: 0, fl: 0, xp: 0}); };
  Object.keys(all).forEach(function (k) {
    if (k.indexOf('k:') !== 0) return;
    let r; try { r = JSON.parse(all[k]); } catch (x) { return; }
    if (r.del || !r.v) return;
    const key = k.slice(2), v = r.v;
    if (key.indexOf('r:') === 0 && v.d && !v.s) {
      const x = slot(v.d), n = +v.n || 0, c = +v.c || 0;
      x.q += n; x.c += c; x.xp += (v.src === 'aamc' ? 2 : 1) * (2 * n + c);
      if (v.src === 'other' && String(v.t).indexOf('cars.') === 0) x.jw += v.pp ? +v.pp : Math.max(1, Math.round(n / 5));
    } else if (key.indexOf('d:') === 0 && v.d && !v.s) {
      const x = slot(v.d); x.rev += +v.reviews || 0; x.nw += +v.newCards || 0;
      x.xp += Math.round((+v.reviews || 0) / 4 + (+v.newCards || 0) / 2);
    } else if (key.indexOf('e:') === 0 && v.d && !v.s) {
      const x = slot(v.d); x.fl++; x.xp += 250;
    } else if (key.indexOf('g:') === 0) {
      g[key.slice(2)] = v;
    }
  });
  const active = function (d) { const x = D[d]; return !!(x && (x.q || x.rev || x.fl)); };
  const back = function (d, n) { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() - n); return Utilities.formatDate(t, 'UTC', 'yyyy-MM-dd'); };
  // same rule as the tracker: days in a row, one missed day in any 7 is forgiven; today counts once something is logged
  let n = 0, d = active(today) ? today : back(today, 1); const rest = [];
  for (let i = 0; i < 400; i++) {
    if (active(d)) { n++; d = back(d, 1); continue; }
    const prev = back(d, 1);
    const near = rest.some(function (r) { return Math.abs(new Date(r) - new Date(d)) < 7 * 864e5; });
    if (active(prev) && !near) { rest.push(d); d = prev; continue; }
    break;
  }
  const days = [];
  for (let i = 27; i >= 0; i--) { const dd = back(today, i), x = D[dd]; days.push({d: dd, on: active(dd), xp: x ? x.xp : 0}); }
  const t = D[today] || {q: 0, c: 0, jw: 0, rev: 0, nw: 0};
  return {v: 4, at: Date.now(), today: today, pulse: n, alive: active(today), restDays: rest.length,
    counts: {questions: t.q, correct: t.c, newCards: t.nw, reviews: t.rev, passages: t.jw},
    goals: {questions: +g.goalQ || 30, newCards: +g.goalNew || 75, passages: +g.goalJW || 1}, days: days};
}

function out(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
