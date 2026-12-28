"""MCAT Tracker Live Sync: sends your Anki progress for the decks you choose to your MCAT Mastery Tracker,
through the same Google Apps Script the tracker already uses: daily counts (reviews, Again, new cards),
per-topic stats (cards, mature, retention) and deck totals. The text of the decks in question_decks is sent too,
to the same script only, so Scroll Toll can ask about them. No other card text leaves Anki.
Topic assignments come from _mcat_tracker_map.json, which the tracker writes into Anki's media folder
whenever it syncs with Anki on your computer."""
import base64, gzip, hashlib, html, json, os, re, threading, time, urllib.request
from datetime import datetime

from aqt import mw, gui_hooks
from aqt.qt import QTimer

ADDON = __name__
# What was already sent, kept across restarts (user_files survives add-on updates), so nothing is sent twice.
_SENT_FILE = os.path.join(os.path.dirname(__file__), "user_files", "sent.json")
try:
    with open(_SENT_FILE, encoding="utf-8") as _f:
        _last_sent = json.load(_f)
except Exception:
    _last_sent = {}
_lock = threading.Lock()


def _save_sent():
    try:
        os.makedirs(os.path.dirname(_SENT_FILE), exist_ok=True)
        with open(_SENT_FILE, "w", encoding="utf-8") as f:
            json.dump(_last_sent, f)
    except Exception:
        pass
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


def topic_stats(db, dids, cmap, deck_names, now_ms=None):
    """Per-topic stats in the tracker's format, plus deck totals. cmap: {"topics": [...], "cards": {cid: idx}}."""
    if not dids:
        return {}, None
    ds = ",".join(str(int(i)) for i in dids)
    cards = db.all(f"select id, ivl, queue, type, reps, lapses, did, odid from cards where did in ({ds}) or odid in ({ds})")
    cut = (now_ms or int(time.time() * 1000)) - 90 * 86400 * 1000
    rec = {cid: (n, p) for cid, n, p in db.all(
        f"select r.cid, count(*), sum(case when r.ease > 1 then 1 else 0 end) from revlog r join cards c on c.id = r.cid "
        f"where r.type = 1 and r.id >= ? and (c.did in ({ds}) or c.odid in ({ds})) group by r.cid", cut)}
    topics, idx = cmap.get("topics") or [], cmap.get("cards") or {}
    per, deck = {}, {"total": 0, "newC": 0, "young": 0, "mature": 0, "suspended": 0, "d": time.strftime("%Y-%m-%d"), "decks": {}}
    for cid, ivl, queue, ctype, reps, lapses, did, odid in cards:
        root = deck_names.get(odid or did, "Other")
        dk = deck["decks"].setdefault(root, {"total": 0, "newC": 0, "young": 0, "mature": 0, "suspended": 0})
        st = "suspended" if queue == -1 else "newC" if ctype == 0 else "mature" if ivl >= 21 else "young"
        for x in (deck, dk):
            x[st] += 1
            x["total"] += 1
        i = idx.get(str(cid))
        if i is None or i >= len(topics):
            continue
        a = per.setdefault(topics[i], {"cards": 0, "mature": 0, "suspended": 0, "reviews": 0, "lapses": 0, "rN": 0, "rP": 0})
        a["cards"] += 1
        a["mature"] += 1 if ivl >= 21 else 0
        a["suspended"] += 1 if queue == -1 else 0
        a["reviews"] += reps or 0
        a["lapses"] += lapses or 0
        n, p = rec.get(cid, (0, 0))
        a["rN"] += n
        a["rP"] += p or 0
    out = {}
    for t, a in per.items():
        ret = round(a["rP"] / a["rN"], 2) if a["rN"] >= 10 else (max(0, round(1 - a["lapses"] / a["reviews"], 2)) if a["reviews"] else None)
        out[t] = {"cards": a["cards"], "mature": a["mature"], "suspended": a["suspended"], "reviews": a["reviews"],
                  "recent": a["rN"], "ret": ret, "src": "ankiconnect", "d": time.strftime("%Y-%m-%d")}
    return out, deck


def _load_map(col):
    try:
        with open(os.path.join(col.media.dir(), "_mcat_tracker_map.json"), encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return None


def _root_names(col, names):
    roots = {}
    for name in names:
        d = col.decks.by_name(name)
        if not d:
            continue
        roots[d["id"]] = name
        for _, child_id in col.decks.children(d["id"]):
            roots[child_id] = name
    return roots


def _trim_sent():
    cut = time.strftime("%Y-%m-%d", time.localtime(time.time() - 10 * 86400))
    for k in [k for k in _last_sent if k.startswith("d:") and k[2:] < cut]:
        _last_sent.pop(k, None)


_KEEP_TAG = re.compile(r"AAMC|UWorld_Books|MileDown|KhanAcademy|Kaplan")


def _plain(s, limit=None):
    """Card HTML as plain text. Pictures become [IMG]."""
    s = re.sub(r"<img[^>]*>", " [IMG] ", s)
    s = re.sub(r"(?s)<(style|script).*?</\1>", " ", s)
    s = re.sub(r"<(sub|sup|b|i|u|em|strong|span|font|a)\b[^>]*>|</(sub|sup|b|i|u|em|strong|span|font|a)>", "", s)
    s = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s))).strip()
    return s if limit is None or len(s) <= limit else s[:limit].rsplit(" ", 1)[0] + "…"


def deck_cards(db, dids):
    """Every note with a card in these decks: [note id, text with {{c1::blanks}}, extra text, tags]."""
    ds = ",".join(str(int(i)) for i in dids)
    out = []
    for nid, flds, tags in db.all(f"select id, flds, tags from notes where id in "
                                  f"(select nid from cards where did in ({ds}) or odid in ({ds})) order by id"):
        f = flds.split("\x1f")
        text, extra = _plain(f[0]), _plain(f[1] if len(f) > 1 else "", 600)
        if "{{c" not in text and extra:      # an ordinary front and back card
            text, extra = f"{text} {{{{c1::{_plain(f[1], 200)}}}}}", ""
        out.append([nid, text, extra.replace("[IMG]", "").strip(), [t for t in tags.split() if _KEEP_TAG.search(t)]])
    return out


def pack_cards(cards):
    raw = json.dumps({"cards": cards}, ensure_ascii=False, separators=(",", ":")).encode()
    return {"h": hashlib.sha256(raw).hexdigest()[:16], "z": base64.b64encode(gzip.compress(raw, 9, mtime=0)).decode()}


_cards_mod = None      # collection state at the last look, so an unchanged collection costs nothing
_cards_busy = False


def push_cards():
    global _cards_mod, _cards_busy
    c = _cfg()
    url, key, names = (c.get("web_app_url") or "").strip(), (c.get("secret_phrase") or "").strip(), c.get("question_decks") or []
    if not url or not key or not names or not mw.col or _cards_busy or _cards_mod == mw.col.mod:
        return
    dids = _deck_ids(mw.col, names)
    if not dids:      # deck renamed or not there: keep the copy that was sent before
        return
    mod, p = mw.col.mod, pack_cards(deck_cards(mw.col.db, dids))
    if _last_sent.get("cards") == p["h"]:
        _cards_mod = mod
        return
    if len(p["z"]) > 450000:
        print("MCAT Tracker Live Sync: the question deck is too large to send")
        _cards_mod = mod
        return
    _cards_busy = True

    def send():
        global _cards_mod, _cards_busy
        try:
            req = urllib.request.Request(url, data=json.dumps({"key": key, "cards": p}).encode(),
                                         headers={"Content-Type": "text/plain;charset=utf-8"})
            with urllib.request.urlopen(req, timeout=40) as r:
                resp = json.loads(r.read().decode() or "{}")
            if resp.get("cards") != p["h"]:      # script versions before 5 answer ok without storing anything
                raise RuntimeError(resp.get("error") or "the Google script needs version 5")
            with _lock:
                _last_sent["cards"] = p["h"]
            _save_sent()
            _cards_mod = mod
        except Exception as e:      # tried again at the next look
            print("MCAT Tracker Live Sync:", e)
        finally:
            _cards_busy = False

    threading.Thread(target=send, daemon=True).start()


def push(days=2, force=False, topics=False):
    c = _cfg()
    url, key, decks = (c.get("web_app_url") or "").strip(), (c.get("secret_phrase") or "").strip(), c.get("decks") or []
    if not url or not key or not decks or not mw.col:
        return
    _trim_sent()
    dids = _deck_ids(mw.col, decks)
    items = {f"d:{d}": v for d, v in compute(mw.col.db, dids, days=days).items()}
    if topics:
        cmap = _load_map(mw.col)
        if cmap:
            per, deck = topic_stats(mw.col.db, dids, cmap, _root_names(mw.col, decks))
            items.update({f"a:{t}": v for t, v in per.items()})
            if deck:
                items["k:deck"] = deck
    with _lock:
        changed = {k: v for k, v in items.items() if force or _last_sent.get(k) != v}
        if not changed:
            return
        previous = {k: _last_sent.get(k) for k in changed}
        _last_sent.update(changed)          # mark now so a second trigger moments later sends nothing
    body = json.dumps({"key": key, "dev": "anki-addon", "set": changed, "del": []}).encode()

    def send():
        try:
            req = urllib.request.Request(url, data=body, headers={"Content-Type": "text/plain;charset=utf-8"})
            with urllib.request.urlopen(req, timeout=25) as r:
                resp = json.loads(r.read().decode() or "{}")
            if not resp.get("ok"):
                raise RuntimeError(resp.get("error") or "no ok")
            _save_sent()
        except Exception as e:  # offline or script error: forget the mark so the next trigger retries
            with _lock:
                for k, v in previous.items():
                    if v is None:
                        _last_sent.pop(k, None)
                    else:
                        _last_sent[k] = v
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
        push(topics=True)


def _start_cards():
    global _cards_timer, _cards_mod
    _cards_mod = None      # another profile may have been opened
    push_cards()
    if _cards_timer is None:
        _cards_timer = QTimer(mw)
        _cards_timer.timeout.connect(push_cards)
        _cards_timer.start(3 * 60 * 1000)      # other add-ons can fill the deck at any time


_cards_timer = None
gui_hooks.reviewer_did_answer_card.append(lambda *a: _debounced())
gui_hooks.state_did_change.append(_state_changed)
gui_hooks.sync_did_finish.append(lambda: push(days=7, topics=True))   # picks up reviews done on your phone
gui_hooks.profile_did_open.append(lambda: QTimer.singleShot(5000, lambda: push(days=7, topics=True)))
gui_hooks.sync_did_finish.append(push_cards)
gui_hooks.profile_did_open.append(lambda: QTimer.singleShot(8000, _start_cards))
