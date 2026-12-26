# MCAT Scroll Toll: Phase 1 feasibility and architecture

> **Superseded in part, 2026-12-26.** The app must be free, and Apple doesn't offer its blocking tools to free accounts. We chose a **web app plus Apple Shortcuts** instead (see [STATUS.md](STATUS.md)). Sections 2-5, 9 and 10 describe the paid native route and are kept for reference. The rules in section 6, tracker notes in section 7 and question-bank notes in section 8 still apply.

Researched 2026-12-26. Evidence labels: **[Apple]** Apple documentation, read directly. **[Forum]** Apple Developer Forums, partly via search excerpts. **[Community]** third-party reports. **[General]** background knowledge, not checked for this document. **[Device test]** unknown until run on a real iPhone.

## 1. Verdict

Feasible as a real blocker, for personal use, without App Store review or a server.

- It needs a **paid Apple Developer Program membership**. Free accounts can't use Family Controls [Forum].
- It needs **no special approval from Apple** while the app is installed from Xcode on your own phone. Approval is needed for TestFlight and the App Store [Apple].
- It is a strong commitment device, not an unbreakable one. You can always withdraw its Screen Time permission in Settings [Forum].

## 2. What iOS allows

| Requirement | Possible? | How, and the catch |
|---|---|---|
| Block chosen apps | Yes | `FamilyActivityPicker` to choose, `ManagedSettings` to shield. Apps are opaque tokens: we can show an app's name and icon, but can't read its name in code or pre-select "Instagram". |
| Ask the question **on** the block screen | **No** | The shield is a system template: icon, text and up to two buttons. It can't show four answers. |
| Tap from the shield into our question screen | Yes, iOS 26.5+ | `ShieldActionResponse.openParentalControlsApp` [Apple]. Apple's page doesn't say whether it works with the self-control ("individual") authorization we need. One developer reports a direct open [Community]. **[Device test]** Fallback: the button sends a notification that you tap. |
| Return to the blocked app automatically | No general way | We don't know which app a token is, so can't launch it. After unlocking you swipe back or tap its icon. |
| Different rewards per app | Yes | Rates are stored against each token. |
| Re-lock when time runs out | Yes, with care | See section 4. |
| Block the websites too | Yes | The picker accepts web domains. Without this, instagram.com is an easy bypass. |
| Stop the app being deleted | Partly | `denyAppRemoval` blocks removal of **all** apps while on, and isn't guaranteed with individual authorization [Forum]. Optional, off by default. |
| Test blocking in the simulator | Don't rely on it | Blocking counts as working only after it passes on a real iPhone. |

## 3. Installing it

| Route | Cost | Real blocking | Apple approval |
|---|---|---|---|
| **Xcode to your iPhone (recommended)** | $99/year [General] | Yes | No |
| TestFlight | same | Yes | Yes, for the app **and** each Screen Time extension [Apple]. Developers report waits of weeks [Forum]. |
| Free Apple ID | $0 | **No** | Not available. Installs also expire after 7 days [Apple]. |

- Xcode needs a Mac. The app must be reinstalled when its signing profile expires, about once a year [General].
- **If you don't want to pay:** a Shortcuts automation ("when Instagram opens, run Scroll Toll") can jump to a question when no earned time is left. This is an interruption, not a block: you can leave the question and disable the automation. The question engine and analytics are the same either way.

## 4. Timers: the riskiest part

Two platform facts drive the design:

1. Apple's background monitor has a **15-minute minimum window** [Forum], but the first reward is 5 minutes.
2. Its usage-based trigger (`eventDidReachThreshold`) has fired early since about iOS 26.0. An Apple engineer called it a "known issue"; reports continue on 26.4 final [Forum].

Decisions:

- **Earned minutes run on the clock**, not on measured in-app use. A 5-minute unlock ends 5 minutes later even if you close Instagram. The unreliable trigger is never used. *Lock now* returns unused minutes to the balance.
- **Unlocks under 15 minutes** use a 15-minute window with an early warning set for the moment time expires; the warning callback re-locks. Unlocks of 15 minutes or more re-lock at the window's end.
- **Backstops:** the expiry is saved as an absolute time and checked again at the window's end, on every shield interaction and whenever our app opens.
- **Fail locked:** if state is missing or unreadable, everything selected is shielded.
- Re-lock accuracy, and whether an app is covered while already open, are **[Device test]**.

## 5. Architecture

Swift 6 and SwiftUI, no third-party dependencies, deployment target iOS 26.5.

React Native and Flutter were rejected: the Screen Time extensions must be native Swift anyway. The existing web app can't be extended to do this, because a web app has no access to these APIs.

```
ios/
  ScrollTollCore/      Swift package, no Apple UI frameworks; tested on Linux and Mac
                       question model + validator, answer check, adaptive selector,
                       spaced repetition, reward ledger, unlock state machine
  App/                 SwiftUI: Home, Question, Analytics, Settings
  ShieldConfiguration/ block screen appearance      (extension)
  ShieldAction/        block screen buttons         (extension)
  ActivityMonitor/     re-lock timer                (extension)
  Questions/           question packs (JSON)
```

| Data | Stored in | Reason |
|---|---|---|
| Questions | Bundled and imported JSON packs, indexed in memory | Offline, versioned, easy to add to |
| Attempts, review schedule, notes, flags, ledger | SwiftData, opened only by the app | Persistent, native |
| Lock state, app tokens, expiry times | One small file in a shared App Group | Extensions have tight memory limits, so they never open the database |

Each extension has its own App ID and needs the Family Controls capability [Apple].

### Flow

```
open Instagram -> shield -> "Answer to unlock" -> question screen
   wrong -> explanation, no reward -> another question
   right -> explanation, minutes credited -> unlock this app -> timer -> shield returns
```

## 6. Product rules

**Rewards.** I read 5 / 15 / 25 as the *total* for a run of 1 / 2 / 3 correct answers, so the answers add 5, then 10, then 10. After three the run restarts, so one run can't grow forever. A 10-minute app scales the ladder by 2. Every number is adjustable.

**Balance.** Credits are a ledger, not a single counter, so daily cap, maximum balance and optional expiry can be checked exactly. Starting values: 60 min/day earned, 30 min maximum balance, expiry at midnight.

**Anti-guessing.** The question is fixed once shown; leaving doesn't swap it. After a wrong answer the next question is different, and there is a short delay while the explanation shows.

**Emergency access.** One 5-minute pass per day, logged in Analytics. With no exit, the likely result is turning the whole app off.

**Selection mix** (adjustable): 40% weak topics, 30% due reviews, 20% new or under-sampled, 10% mastered. No topic more than twice in a row. Topic accuracy is smoothed, so one miss doesn't brand a topic "weak".

**Spaced repetition.** An SM-2-style schedule per question. Misses return after about 10 minutes at the earliest, then 1 day, then growing intervals. Slow correct answers grow more slowly than fast ones.

**CARS.** Gate questions use short original passages (about 120-200 words). Full-length passages belong in a separate practice mode, not at the toll gate.

**Design.** System typography, light and dark, one accent colour, no mascots, coins or confetti.

## 7. Fit with the existing tracker in this repo

The web tracker already holds a 124-topic AAMC outline plus UWorld, AAMC and Anki results. The iOS app should build on it:

- **Reuse its topic IDs**, so results line up. Your requested subjects map onto them; missing ones (such as Evolution) get checked and added.
- **Seed weak topics** from its results, by backup-file import first.
- **Optional sync** through your existing Google script, sending one summary per topic per day. The app works fully without it.
- **Known trap:** the tracker counts any "other" CARS record as at least one Jack Westin passage. Synced CARS questions would inflate your passage goal, so they need their own source type first.

This repository is **public**. Code and original questions are fine here. Personal notes, results, sync secrets and imported UWorld or AAMC material must never be committed.

## 8. Question bank

Core risk after timers: a wrong answer key would teach you wrong facts.

- All questions original, A-D, one key, difficulty 1-5, a reason for each wrong option.
- An automated validator rejects malformed items, duplicates and lopsided answer-letter distribution. It **can't** prove the science is right.
- Calculations are recomputed by script where possible. Every question has a *Report error* button that removes it from rotation.
- First pack: about 200 questions across all four sections, then more by topic. At 20 questions a day, 200 lasts about 10 days before repeats, so expansion is ongoing work.
- Questions from your own notes: imported as packs prepared outside the app. In-app generation is deferred, since it needs either a paid API or an on-device model of unproven quality.

## 9. What can be tested where

| | This cloud session | Mac + simulator | Your iPhone |
|---|---|---|---|
| Core logic, question validator | Yes (Swift 6.2 confirmed running) | Yes | Yes |
| SwiftUI compiles, screens, persistence | No | Yes | Yes |
| Real blocking, shield tap, re-lock | No | No | **Only here** |

GitHub also offers Mac build machines with Xcode 27, which could compile the app on every push. I haven't set one up.

## 10. Plan

1. **Device spike (first, needs your iPhone).** A tiny app: pick one app, shield it, open from the shield, unlock for 5 minutes, re-lock. Checks: shield tap opens our app; re-lock works with our app force-quit, phone locked, and after restart; web domains are covered; the app is covered while already open.
2. **Core package**, with tests: questions, answers, ledger, unlock states, selector, repetition. Needs no device, so it can proceed alongside the spike.
3. **App screens and first question pack.**
4. **Full blocking**, using what the spike proved.
5. **Analytics, imports, tracker sync.**
6. **End-to-end test on the phone and install guide.**

**If the spike fails:** a broken shield tap means using the notification route. Unreliable short re-locks mean raising the smallest unlock to 15 minutes (three questions).

## Sources

- [ShieldActionResponse](https://developer.apple.com/documentation/managedsettings/shieldactionresponse) and [openParentalControlsApp](https://developer.apple.com/documentation/managedsettings/shieldactionresponse/openparentalcontrolsapp)
- [Configuring Family Controls](https://developer.apple.com/documentation/xcode/configuring-family-controls)
- [Compare memberships](https://developer.apple.com/support/compare-memberships/)
- [DeviceActivitySchedule](https://developer.apple.com/documentation/deviceactivity/deviceactivityschedule)
- Forum: [free accounts](https://developer.apple.com/forums/thread/803362), [15-minute limit](https://developer.apple.com/forums/thread/736496), [warning-time workaround](https://developer.apple.com/forums/thread/747557), [early-firing bug](https://developer.apple.com/forums/thread/809410), [denyAppRemoval](https://developer.apple.com/forums/thread/729637)
- Community: [shield opens app directly](https://github.com/AdvayMonga/crashcards/pull/22)
- [Xcode 27 build machines](https://github.blog/changelog/2026-10-15-xcode-27-runner-image-generally-available)
