# Resolutions

A personal goal tracking web app. It is a static site with no backend, served by GitHub Pages from `main`.
Goals are **not** in this repository: they are saved on the device and, when sync is on, in one JSON file (`data/resolutions.json`) in a private repository.

## Files
- `core.js`: goal logic (progress, pace, categories, sub-goals, charts' numbers, the board, ideas, joining two copies of the data). No screen code.
- `sources.js`: turns data from Personal Bests and Oakey LTM into progress for linked goals. No screen code or network.
- `github.js`: reads and writes the data file, and reads the other apps' files, through the GitHub API
- `store.js`: the data in memory, saving, syncing, and reading the connected apps (`READ`)
- `access.js`: the passcode, this device's 30 days, and log-in and session counts. `gate.js` holds its screens.
- `app.js`: the frame, the menu, the keyboard shortcuts, and when to redraw. `update.js` is the window that updates any goal, and `month.js` has the monthly focus, the recap and the journal. `board.js`, `insight.js` (the Charts page), `goals.js`, `settings.js` and `celebrate.js` are the screens, `gallery.js` is for choosing a block by eye, `sample.js` makes up numbers for previews, `categories.js` the row of categories on a phone and the window about one, `charts.js` every chart, and `ui.js` the shared pieces (forms, dialogs, drag and drop).
- `plan.js`: seasons, starting fresh, setting a goal aside, which goals are tracked (`isTracked` in `core.js` decides), and the slider on a goal. `share.js` makes the picture of the year and the link to the family page. `family.html` and `family.js` are that page: all it shows is in the part of the link after `#`, which is never sent to a server, so no goals are published.
- `scripture.js`: the books, chapters and verses of the New Testament and the Book of Mormon, and how much of them has been read. `reading.js` is the choice of book and chapter that updates such a goal.
- `versions.js`: the version number and its history, shown in Settings. `news.js` shows what is new once on each device after an update, and offers a new version while the app is in use.
- `theme.js`: light, dark or match device. Runs before the page is drawn.
- `sw.js`, `manifest.webmanifest`, `icons/`: install to the home screen, and open offline
- `fonts/`: Hanken Grotesk, under the SIL Open Font License
- `tests/`: run with `npm test`

## The passcode
It is a screen lock, not encryption. The passcode is never saved: the private data file holds a salted PBKDF2 check. **Never put the passcode or its check in this public repository.** The goals on GitHub are protected by the private repository and the access token.

## Connecting a device
Goals sync through GitHub. Each device needs the access token once: Settings, Sync, Copy token on a device that syncs, then paste it on the new one. It is kept on the device only. After that the device asks for the passcode every 30 days, and only opens when its name has the owner's name in it (`isOurs` in `access.js`). **Never put the token in this repository, encrypted or not.** A short passcode can be guessed quickly.

## Connected apps
A goal can take its progress from another app instead of typed updates (`goal.source` holds a metric id).
- **Personal Bests:** `data/personal-bests.json` and `strava/runs.json` in the private `personal-bests-tracker` repository
- **Oakey LTM:** `ltm/state.json` in the private `ltm-data` repository, and `ltm/toggl.json`, which an hourly job there fills with new Toggl sessions. Language hours also need the Toggl history built into LTM's page (`const DATA = …`), read from `/oakey-ltm/index.html` on this same web address. If LTM changes how it stores that line, update `readHistory`.
- **Lexium:** `stats/lexium.json` in the private `lexium-backups` repository: counts by day and language, which a nightly job there gets from Lexium's `resolutions-stats` function

The sync token must include both repositories. Resolutions only reads them. Progress is copied into the goals file as entries marked `feed`.

## Shipping a change
1. Give it a version: add an entry at the top of `versions.js`, in plain words, and put the same number in `CACHE` in `sw.js`. List any new file in `SHELL`.
   - `1.4.0` to `1.5.0`: something new, or a visible change to how something works
   - `1.4.0` to `1.4.1`: a fix, or a small touch-up
   - `1.4.0` to `2.0.0`: a redesign, or a change to how the data is saved
   - No new version for changes that never reach the app: tests, this file, workflows

   `npm test` fails when the app's files differ from `main` without a new version. It also runs on every pull request.
2. Run `npm test`, and check the screens at phone size (390×844).
3. Merge to `main`. Pages updates in a minute or two.

Other apps share this web address, so storage keys start with `resolutions.` and cache names with `resolutions-`.
