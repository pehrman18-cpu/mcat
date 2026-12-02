// MCAT Mastery Tracker: Google Calendar feed for the Planner + sync between your devices. (script v2)
// 1) script.google.com > New project > replace everything with this file.
// 2) Set KEY to the same secret phrase you enter in the app (Planner > Google Calendar).
// 3) Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone. Copy the /exec URL into the app.
// Updating from v1: paste over the old code (keep your KEY), Save, then Deploy > Manage deployments > pencil > Version: New version > Deploy. The URL stays the same.
// Sync data is stored in this script's own properties (not your Drive) and pruned after 60 days.
// It only shares event titles, times, colors and calendar names, and only with someone who has both the URL and the KEY.
const KEY = 'PUT-YOUR-SECRET-PHRASE-HERE';
const COLORS = {1:'#7986cb',2:'#33b679',3:'#8e24aa',4:'#e67c73',5:'#f6bf26',6:'#f4511e',7:'#039be5',8:'#616161',9:'#3f51b5',10:'#0b8043',11:'#d50000'};

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (KEY.indexOf('PUT-YOUR') === 0 || p.key !== KEY) return out({error: 'Wrong secret phrase'});
  if (p.action === 'ping') return out({v: 2});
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
    let ts = Date.now();
    while (props.getProperty('b' + ts) !== null) ts++;
    const s = JSON.stringify({dev: body.dev || '', ts: ts, set: body.set || {}, del: body.del || []});
    const parts = {}, n = Math.ceil(s.length / 2000) || 1;
    for (let i = 0; i < n; i++) parts['b' + ts + '_' + i] = s.substr(i * 2000, 2000);
    prune(props);
    props.setProperties(parts);
    props.setProperty('b' + ts, String(n));
    return out({ok: true, ts: ts});
  } catch (x) {
    return out({error: 'Sync storage full or unavailable: ' + x.message});
  } finally {
    lock.releaseLock();
  }
}

function pull(dev, since) {
  const props = PropertiesService.getScriptProperties(), all = props.getProperties(), batches = [];
  let now = since;
  Object.keys(all).forEach(function (k) {
    const m = k.match(/^b(\d+)$/);
    if (!m) return;
    const ts = Number(m[1]);
    if (ts > now) now = ts;
    if (ts <= since) return;
    let s = '';
    for (let i = 0; i < Number(all[k]); i++) s += all[k + '_' + i] || '';
    try { const b = JSON.parse(s); if (b.dev !== dev) batches.push(b); } catch (x) {}
  });
  batches.sort(function (a, b) { return a.ts - b.ts; });
  return {batches: batches, now: now};
}

function prune(props) {
  const all = props.getProperties(), cut = Date.now() - 60 * 864e5;
  Object.keys(all).forEach(function (k) {
    const m = k.match(/^b(\d+)(_\d+)?$/);
    if (m && Number(m[1]) < cut) props.deleteProperty(k);
  });
}

function out(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
