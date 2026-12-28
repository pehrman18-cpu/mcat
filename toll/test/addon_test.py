"""The Anki add-on's deck export, run without Anki:  python3 toll/test/addon_test.py"""
import base64, gzip, importlib.util, json, os, sqlite3, sys, types
sys.dont_write_bytecode = True
class Hook(list):
    pass
hooks = types.SimpleNamespace(reviewer_did_answer_card=Hook(), state_did_change=Hook(), sync_did_finish=Hook(), profile_did_open=Hook())
aqt, qt = types.ModuleType("aqt"), types.ModuleType("aqt.qt")
aqt.mw, aqt.gui_hooks, qt.QTimer = types.SimpleNamespace(col=None), hooks, object
sys.modules.update({"aqt": aqt, "aqt.qt": qt})
here = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("addon", os.path.join(here, "../../anki-addon/__init__.py"))
A = importlib.util.module_from_spec(spec); spec.loader.exec_module(A)
A._save_sent = lambda: None
class DB:
    def __init__(self, c): self.c = c
    def all(self, q, *a): return self.c.execute(q, a).fetchall()
c = sqlite3.connect(":memory:")
c.executescript("create table notes(id,flds,tags); create table cards(id,nid,did,odid)")
add = lambda i, f, t, did, odid=0: (c.execute("insert into notes values(?,?,?)", (i, f, t)), c.execute("insert into cards values(?,?,?,?)", (i * 10, i, did, odid)))
add(1, "S<sub>N</sub>1 is <b>{{c1::unimolecular}}</b>&nbsp;<img src='a.png'>\x1fMore <i>here</i> <img src=b>", " #AK::#AAMC::5D-x !AK_UpdateTags::y ", 7)
add(2, "Front\x1f<div>Back</div>", "", 9, 7)      # an ordinary card, now in a filtered deck
add(3, "Other {{c1::deck}}\x1f", "", 8)
got = A.deck_cards(DB(c), {7})
assert got == [[1, "SN1 is {{c1::unimolecular}} [IMG]", "More here", ["#AK::#AAMC::5D-x"]], [2, "Front {{c1::Back}}", "", []]], got
p = A.pack_cards(got)
assert json.loads(gzip.decompress(base64.b64decode(p["z"])))["cards"] == got and p == A.pack_cards(got)
# sending: once per change, again after a failure, and an old script is not taken for success
sent, reply = [], {"ok": True, "ts": 1}
class R:
    def __enter__(s): return s
    def __exit__(s, *a): pass
    def read(s): return json.dumps(reply).encode()
A.urllib.request.urlopen = lambda req, timeout: (sent.append(json.loads(req.data)), R())[1]
A.threading.Thread = lambda target, daemon: types.SimpleNamespace(start=target)
A.print = lambda *a: None
cfg = {"web_app_url": "https://script.google.com/x", "secret_phrase": "k", "question_decks": ["D"]}
A._cfg, A._deck_ids, A._last_sent = lambda: cfg, lambda col, names: {7}, {}
A.mw.col = types.SimpleNamespace(mod=1, db=DB(c))
A.push_cards(); assert len(sent) == 1 and "cards" not in A._last_sent
reply = {"ok": True, "cards": p["h"]}; A.push_cards(); A.push_cards(); assert len(sent) == 2
A.mw.col.mod = 2; A.push_cards(); assert len(sent) == 2      # reviews change the collection, not the deck text
c.execute("delete from cards where nid=2"); A.mw.col.mod = 3; reply["cards"] = A.pack_cards(got[:1])["h"]; A.push_cards(); assert len(sent) == 3
A._deck_ids = lambda col, names: set(); A.mw.col.mod = 4; A.push_cards(); assert len(sent) == 3      # a renamed deck does not wipe the copy
cfg["question_decks"] = []; A.push_cards(); assert len(sent) == 3
print("add-on checks passed")
