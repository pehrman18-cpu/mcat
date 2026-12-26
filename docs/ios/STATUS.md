# Scroll Toll status

"Done" means built **and** tested; where it was tested is stated.

## Completed
- Phase 1: feasibility and architecture ([PHASE1.md](PHASE1.md))
- Confirmed Swift 6.2 compiles and runs tests in the cloud session

## Outstanding
- [ ] Device spike: shield, shield-to-app, 5-minute re-lock (needs iPhone, Mac, paid developer account)
- [ ] Phase 2: core package, question pack 1, dashboard, question screen, rewards
- [ ] Phase 3: app selection, unlocking, automatic re-lock
- [ ] Phase 4: analytics, adaptive selection, spaced repetition, imports, tracker sync
- [ ] Phase 5: end-to-end tests on iPhone, install guide

## Known limitations
- No application code exists yet; nothing has run on an iPhone.
- Questions can't appear on the block screen itself.
- The app can't return you to the blocked app automatically.
- Screen Time permission can be withdrawn in Settings, which ends all blocking.
- Unconfirmed: shield button opening the app under individual authorization; accuracy of re-locks under 15 minutes.
