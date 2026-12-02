// MCAT Mastery Tracker: read-only Google Calendar feed for the Planner.
// 1) script.google.com > New project > replace everything with this file.
// 2) Set KEY to the same secret phrase you enter in the app (Planner > Google Calendar).
// 3) Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone. Copy the /exec URL into the app.
// It only shares event titles, times, colors and calendar names, and only with someone who has both the URL and the KEY.
const KEY = 'PUT-YOUR-SECRET-PHRASE-HERE';
const COLORS = {1:'#7986cb',2:'#33b679',3:'#8e24aa',4:'#e67c73',5:'#f6bf26',6:'#f4511e',7:'#039be5',8:'#616161',9:'#3f51b5',10:'#0b8043',11:'#d50000'};

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (KEY.indexOf('PUT-YOUR') === 0 || p.key !== KEY) return out({error: 'Wrong secret phrase'});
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

function out(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
