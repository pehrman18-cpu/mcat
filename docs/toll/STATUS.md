# Scroll Toll status

A free web app in `/toll/`, beside the tracker on the same GitHub Pages site. Opening a distracting app will run a Shortcuts automation that sends you to a question. It interrupts; it does not block.

"Done" means built **and** tested; where it was tested is stated.

## Completed
Tested with automated tests and in desktop Chromium at iPhone size. **Not yet tried on an iPhone or in Safari.**
- Question engine: grading, shuffled choices, adaptive mix, spaced repetition, variety across topics and sections
- 476 original questions on the tracker's topic IDs: 336 standalone; 83 on 16 study passages with tables and figures; 57 CARS (8 passages of 580 to 650 words, 3 short ones). Every science and psych/soc topic has at least 3
- Exam format: passage sets of 4 to 6 (5 to 7 for the long CARS passages) stay together; new science questions are tagged with the AAMC skill they test
- Weak-topic practice: standalone questions on the weakest topics, from answers here and from the tracker
- The user's own Anki deck as the question source: a private question file added on the device, quick fill-in-the-blank cards for new notes, and other questions on the same topics when none are due. The deck and its questions are never in this repository
- Anki sync: the add-on sends the chosen deck's text to the user's Google script (version 5), and Scroll Toll fetches it. Tested without Anki and in the simulated Google environment, **not yet with the real ones**
- Rewards: 5/15/25 ladder, per-app rates, daily cap of 60 minutes; unused minutes carry over, up to 60
- Screens: basic home, question, explanation; flag, note, report an error
- Spending minutes: unlock an app for a chosen time (Snapchat from 1 minute), add time, lock early and keep the rest
- Ready-made shortcut files, signed on a Mac by `toll/install.sh`. Their logic passes in a stand-in for the Shortcuts app; the user reports the Instagram one works on their iPhone
- Tracker connection, tested against the real `gcal-script.gs` in a simulated Google environment: daily results by topic go to the tracker; UWorld, AAMC and Anki results steer question choice here
- Progress saved on the device; works offline; a question can't be swapped by leaving, or paid twice

## Outstanding, in order
- [ ] Try the other apps on the iPhone (the user reports Instagram works)
- [ ] Settings screen (limits, rates, subjects, CARS, difficulty; the engine already supports these)
- [ ] Backup and restore
- [ ] Analytics and mastery map
- [ ] Exam-style questions for cards added to the deck later (written in batches; until then they are quick cards)

## Known limitations
- Links that open Disney+, HBO Max, Paramount+ and Apple TV are web links and may open the website instead of the app. No app link has been tried on a phone.
- It interrupts, it does not block. You can leave the question or switch the shortcut off.
- An app that is already open stays open when time runs out. A timer goes off, and the next opening is stopped.
- iOS 27 Shortcuts details came from published guides, not from Apple's manual or a phone, so wording may differ.
- Each stop may open a new Safari tab.
- Progress lives in one browser on one device. Clearing Safari's website data deletes it, and there is no backup yet.
- 476 questions is about 24 days at 20 a day before only reviews are left. The three CARS strategy topics have no questions.
- Quick cards skip notes with pictures or typeset equations, and trust the user when a typed answer is not a clear match. They do not count toward the tracker.
- The question file lives only on the device it was added to.
- Calculations were recomputed by script. The rest of the science has had no independent expert review; use *Report an error* on anything doubtful.
- Only first tries count toward tracker mastery; repeats count toward daily questions. The Claude iPhone widget doesn't count Scroll Toll yet.

## For development
- Tests: `node --test toll/test/*.test.mjs`, `node toll/test/browser.mjs` and `node toll/test/browser-tracker.mjs` (the last two need Playwright)
- `python3 toll/test/shortcuts_test.py` checks the shortcut files. After changing the app list, run `python3 toll/tools/shortcuts.py`
- `python3 toll/test/addon_test.py` checks the Anki add-on's deck export
- A private question file: `node toll/tools/packs.mjs in.txt out.json`. Do not commit it
- After changing any file in `toll/`: `node toll/tools/stamp.mjs`, so phones pick up the update
- Questions are written in `toll/packs/src/*.txt`. After changing them: `node toll/tools/packs.mjs`, then the stamp command above
