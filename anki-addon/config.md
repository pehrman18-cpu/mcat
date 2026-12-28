**MCAT Tracker Live Sync**

- `web_app_url`: the same Web app URL you entered in the tracker (Planner › Google Calendar). Ends in `/exec`.
- `secret_phrase`: the same secret phrase as in the tracker.
- `decks`: the decks to count (subdecks included).

- `question_decks`: decks whose card text is sent to your own Google script so Scroll Toll can ask about them. Use `[]` to send none. Needs script version 5.

Sends daily counts (reviews, Again, new cards) every few minutes while you study; when you finish a session or sync with AnkiWeb it also sends per-topic stats and deck totals. Topic assignments come from a small file the tracker writes into Anki whenever it syncs on your computer. No other card content leaves Anki.
