# MCAT Mastery Tracker: free hosting and iPhone install

This folder is the complete app. It's a static web app (PWA): no server, no database account, no subscription. It costs $0 to host on GitHub Pages.

## 1. Put it online (one time, about 10 minutes)

You need a free GitHub account (github.com/signup). No coding or Git commands required.

1. Sign in to GitHub, click **+** (top right), then **New repository**.
2. Name it `mcat` and set it to **Public**. GitHub Pages is free for public repositories. Your study data is never uploaded; only the app code is public.
3. Click **Create repository**, then click the link **uploading an existing file**.
4. Unzip `mcat-tracker.zip` on your computer, open the folder, select **all the files inside it** (not the folder itself), and drag them onto the GitHub page. Click **Commit changes**.
5. Open the repository's **Settings** tab, then **Pages** in the left menu. Under *Build and deployment*, set Source to **Deploy from a branch**, Branch to **main**, folder **/ (root)**, then **Save**.
6. Wait 1–2 minutes and refresh that page. It will show your address, e.g. `https://YOUR-USERNAME.github.io/mcat/`.

## 2. Install on your iPhone

1. Open that address in **Safari** (it has to be Safari for Add to Home Screen to install a full app).
2. Tap the **Share** button, then **Add to Home Screen**, then **Add**.
3. Open it from the home-screen icon from now on. It runs full-screen like a normal app and works offline after the first load.

Important: the home-screen app keeps its **own** saved data, separate from Safari tabs. Always open it from the icon.

## 3. Move your existing data over

Data saved in the claude.ai preview lives at a different web address, so it doesn't carry over automatically.

1. In the claude.ai version: **Settings (top right) → Copy backup** (or Download backup).
2. In the installed app: **Settings → Restore**. Paste the text and tap **Restore pasted backup**, or choose the downloaded file.

## 4. Keep your data safe

- Data is saved automatically on the device, in the browser's database with a local-storage copy, and the app asks iOS to protect it from cleanup.
- It is **not** synced between devices yet, and deleting the home-screen app deletes its data.
- **Download a backup weekly** (Settings → Download backup). Save it to Files or iCloud Drive.

## 5. Updating the app later

When you get new app files: upload them to the same repository (drag in, **Commit changes**; same names overwrite). Open `sw.js` and bump the version (`mcat-v2.0.0` → `mcat-v2.0.1`) so phones fetch the update. Close and reopen the app twice to load it.

## Adding results after a block (no Claude needed)

Dashboard → **+ UWorld / + AAMC / + Jack Westin / + Anki**.
- **UWorld:** copy the test's Subjects table (subjects expanded) and paste.
- **AAMC:** copy the Section Bank / Question Pack review list (each question's content category, e.g. 5D, and correct/incorrect) and paste, or type lines like `5D 8 6`. Pick the material to update its progress too.
- **Jack Westin:** passage type, questions, correct (minutes optional).
- **Anki:** cards reviewed today (Again optional). Topic-level card stats: AnkiConnect sync in the app on your computer; with sync on they reach your phone.

## Sync between phone and computer

Connect Google Calendar on each device with the same Web app URL and secret phrase. Results, Anki stats, scores, AAMC progress and self-ratings then sync automatically (on open, and a few seconds after each change). Planner sessions and notes stay on each device. Requires script v2: paste the new `gcal-script.gs` over the old one (keep your KEY), Save, then Deploy → Manage deployments → pencil → Version: New version → Deploy.

## Adding UWorld results (details)

1. In UWorld, open the test's results, tap **Subjects**, and expand each subject (+) so the subtopics show.
2. Select the whole table (from NAME down to the last row) and copy it.
3. In the app: **Practice → UWorld → Paste test results**. Set the test date, paste, check the preview, tap **Add**.

Categories that cover several app topics (e.g. Circulation and Respiration) are split across them in whole questions. If a category isn't recognized, pick a topic once and the app remembers it. Pasting the same test twice is blocked; **Undo last import** removes the most recent paste. You can also type lines like `Fluids 6 3` (questions, then correct).

## Google Calendar in the Planner (one time, about 5 minutes, on a computer)

In the app: **Planner → Connect Google Calendar**, then follow the steps on screen. In short: paste `gcal-script.gs` into a new project at script.google.com, set its KEY line to the secret phrase shown in the app, deploy it as a Web app (Execute as Me, access Anyone), and paste the `/exec` URL into the app. Events from all calendars you have checked in Google Calendar appear in the Planner. It's read-only: add and edit events in Google Calendar. Check off events in the app to track them. Grape-colored events, or ones with study words in the title, count toward your daily study goal.

## Optional: AnkiConnect sync (computer only)

Lets the app read your Anki cards directly and map them to topics by tag.

1. In Anki desktop: **Tools → Add-ons → Get Add-ons**, code `2055492159`. Restart Anki.
2. **Tools → Add-ons → AnkiConnect → Config**, add your site address (e.g. `https://YOUR-USERNAME.github.io`) to `webCorsOriginList`. Restart Anki.
3. Open the app in Chrome, Edge or Firefox on that computer: **Practice → Anki → AnkiConnect sync**.

This works only on a computer with Anki open. On iPhone, use **Log today's reviews** or the card CSV import.

## What's in the folder

| File | Purpose |
|---|---|
| `index.html` | App shell |
| `styles.css` | Design |
| `outline.js` | The 124-topic AAMC content outline |
| `app.js` | All logic: mastery engine, imports, analytics, planner, storage |
| `manifest.webmanifest`, `sw.js`, `*.png` | Home-screen install, offline support, icons |
