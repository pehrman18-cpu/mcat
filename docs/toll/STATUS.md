# Scroll Toll status

A free web app in `/toll/`, beside the tracker on the same GitHub Pages site. Opening a distracting app will run a Shortcuts automation that sends you to a question. It interrupts; it does not block.

"Done" means built **and** tested; where it was tested is stated.

## Completed
Tested with automated tests and in desktop Chromium at iPhone size. **Not yet tried on an iPhone or in Safari.**
- Question engine: grading, shuffled choices, adaptive mix, spaced repetition, variety across topics and sections
- First pack: 60 original questions (9 CARS on 3 passages), using the tracker's 124 topic IDs
- Rewards: 5/15/25 ladder, per-app rates, daily cap, maximum balance, midnight expiry
- Screens: basic home, question, explanation; flag, note, report an error
- Progress saved on the device; works offline; a question can't be swapped by leaving, or paid twice

## Outstanding, in order
- [ ] Shortcuts link: open question, spend minutes, reopen the app, timer at expiry (needs testing on your iPhone)
- [ ] Settings screen (limits, rates, subjects, CARS, difficulty; the engine already supports these)
- [ ] Backup and restore
- [ ] Analytics and mastery map
- [ ] More questions (60 now; about 200 is the first target)
- [ ] Question pack import, tracker sync and starting from your UWorld/Anki weak areas

## Known limitations
- Nothing restricts any app yet: earned minutes can't be spent until the Shortcuts step exists.
- Without a paid account, no version can lock an app that is already open.
- Progress lives in one browser on one device. Clearing Safari's website data deletes it, and there is no backup yet.
- 60 questions is about three days at 20 a day before repeats. They cover 54 of 124 topics.
- Calculations were recomputed by script. The rest of the science has had no independent expert review; use *Report an error* on anything doubtful.

## For development
- Tests: `node --test toll/test/*.test.mjs` and `node toll/test/browser.mjs` (needs Playwright)
- After changing any file in `toll/`: `node toll/tools/stamp.mjs`, so phones pick up the update
