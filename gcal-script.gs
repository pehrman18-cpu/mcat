// MCAT Mastery Tracker: Google Calendar feed for the Planner + sync between your devices. (script v3)
// 1) script.google.com > New project > replace everything with this file.
// 2) Set KEY to the same secret phrase you enter in the app (Planner > Google Calendar).
// 3) Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone. Copy the /exec URL into the app.
// Updating from v1 or v2: paste over the old code (keep your KEY), Save, then Deploy > Manage deployments > pencil > Version: New version > Deploy. The URL stays the same.
// Sync data is stored in this script's own properties (not your Drive): only the latest value of each item, so storage stays small.
// Deletions are remembered for 60 days. v2 history is converted automatically on first use.
// It only shares event titles, times, colors and calendar names, and only with someone who has both the URL and the KEY.
const KEY = 'PUT-YOUR-SECRET-PHRASE-HERE';
const COLORS = {1:'#7986cb',2:'#33b679',3:'#8e24aa',4:'#e67c73',5:'#f6bf26',6:'#f4511e',7:'#039be5',8:'#616161',9:'#3f51b5',10:'#0b8043',11:'#d50000'};

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (KEY.indexOf('PUT-YOUR') === 0 || p.key !== KEY) return out({error: 'Wrong secret phrase'});
  if (p.action === 'ping') return out({v: 3});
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

function out(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
