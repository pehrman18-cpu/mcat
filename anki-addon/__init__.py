"""MCAT Tracker Live Sync: sends your daily Anki counts (reviews, Again, new cards) for the decks you
choose to your MCAT Mastery Tracker, through the same Google Apps Script the tracker already uses.
Only daily counts leave Anki: no card text, no deck contents."""
import json, threading, urllib.request
from datetime import datetime

from aqt import mw, gui_hooks
from aqt.qt import QTimer

ADDON = __name__
_last_sent = {}          # date -> stats already sent this session
_timer = None
DEBOUNCE_MS = 3 * 60 * 1000   # while studying: at most one send every 3 minutes


def _cfg():
    return mw.addonManager.getConfig(ADDON) or {}


def _deck_ids(col, names):
    ids = set()
    for name in names:
        d = col.decks.by_name(name)
        if not d:
            continue
        ids.add(d["id"])
        for _, child_id in col.decks.children(d["id"]):
            ids.add(child_id)
    return ids


def compute(db, dids, days=7, now=None):
    """Daily counts by local calendar date (matches the tracker): reviews, again, new cards, hard/good/easy.
    Manual reschedules (revlog type 4) are ignored. A card is 'new' on the day of its first review."""
    if not dids:
        return {}
    now = now or datetime.now()
    start = datetime(now.year, now.month, now.day).timestamp() - 86400 * (days - 1)
    start_ms = int(start * 1000)
    ds = ",".join(str(int(i)) for i in dids)
    in_decks = f"(c.did in ({ds}) or c.odid in ({ds}))"
    out = {}

    def day(ms):
        return datetime.fromtimestamp(ms / 1000).strftime("%Y-%m-%d")

    def slot(d):
        return out.setdefault(d, {"d": d, "reviews": 0, "again": 0, "newCards": 0, "hard": 0, "good": 0, "easy": 0})

    rows = db.all(f"select r.id, r.ease, r.type from revlog r join cards c on c.id = r.cid "
                  f"where r.id >= ? and r.type != 4 and {in_decks}", start_ms)
    for rid, ease, rtype in rows:
        x = slot(day(rid))
        x["reviews"] += 1
        if ease == 1:
            x["again"] += 1
        elif rtype == 1 and ease in (2, 3, 4):
            x[{2: "hard", 3: "good", 4: "easy"}[ease]] += 1
    firsts = db.all(f"select min(r.id) from revlog r join cards c on c.id = r.cid "
                    f"where r.type != 4 and {in_decks} group by r.cid having min(r.id) >= ?", start_ms)
    for (rid,) in firsts:
        slot(day(rid))["newCards"] += 1
    # days with no reviews still count as zero, so an undone review clears correctly
    for k in range(days):
        slot(datetime.fromtimestamp(start + 86400 * k + 43200).strftime("%Y-%m-%d"))
    return out


def push(days=2, force=False):
    c = _cfg()
    url, key, decks = (c.get("web_app_url") or "").strip(), (c.get("secret_phrase") or "").strip(), c.get("decks") or []
    if not url or not key or not decks or not mw.col:
        return
    stats = compute(mw.col.db, _deck_ids(mw.col, decks), days=days)
    changed = {d: v for d, v in stats.items() if force or _last_sent.get(d) != v}
    if not changed:
        return
    body = json.dumps({"key": key, "dev": "anki-addon", "set": {f"d:{d}": v for d, v in changed.items()}, "del": []}).encode()

    def send():
        try:
            req = urllib.request.Request(url, data=body, headers={"Content-Type": "text/plain;charset=utf-8"})
            with urllib.request.urlopen(req, timeout=25) as r:
                resp = json.loads(r.read().decode() or "{}")
            if resp.get("ok"):
                _last_sent.update(changed)
        except Exception as e:  # offline or script error: try again on the next trigger
            print("MCAT Tracker Live Sync:", e)

    threading.Thread(target=send, daemon=True).start()


def _debounced(*_args):
    global _timer
    if _timer is None:
        _timer = QTimer(mw)
        _timer.setSingleShot(True)
        _timer.timeout.connect(lambda: push())
    if not _timer.isActive():
        _timer.start(DEBOUNCE_MS)


def _state_changed(new_state, old_state):
    if old_state == "review" and new_state != "review":   # finished or paused a study session
        push()


gui_hooks.reviewer_did_answer_card.append(lambda *a: _debounced())
gui_hooks.state_did_change.append(_state_changed)
gui_hooks.sync_did_finish.append(lambda: push(days=7))           # picks up reviews done on your phone
gui_hooks.profile_did_open.append(lambda: QTimer.singleShot(5000, lambda: push(days=7)))
