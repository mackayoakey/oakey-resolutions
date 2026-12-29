# Resolutions

A personal goal tracking web app. It is a static site with no backend, served by GitHub Pages from `main`.
Goals are **not** in this repository: they are saved on the device and, when sync is on, in one JSON file (`data/resolutions.json`) in a private repository.

## Files
- `core.js`: goal logic (progress, pace, categories, sub-goals, charts' numbers, the board, ideas, joining two copies of the data). No screen code.
- `sources.js`: turns data from Personal Bests and Oakey LTM into progress for linked goals. No screen code or network.
- `github.js`: reads and writes the data file, and reads the other apps' files, through the GitHub API
- `store.js`: the data in memory, saving, syncing, and reading the connected apps (`READ`)
- `access.js`: the passcode, this device's 30 days, and log-in and session counts. `gate.js` holds its screens.
- `account.js`: signs in with the Lexium account (Supabase) so a new device gets its GitHub connection without a token being pasted
- `app.js`: the frame, the menu, and when to redraw. `board.js`, `goals.js`, `settings.js` and `celebrate.js` are the screens, `charts.js` every chart, and `ui.js` the shared pieces (forms, dialogs, drag and drop).
- `versions.js`: the version number and its history, shown only in Settings
- `theme.js`: light, dark or match device. Runs before the page is drawn.
- `sw.js`, `manifest.webmanifest`, `icons/`: install to the home screen, and open offline
- `fonts/`: Hanken Grotesk, under the SIL Open Font License
- `tests/`: run with `npm test`

## The passcode
It is a screen lock, not encryption. The passcode is never saved: the private data file holds a salted PBKDF2 check. **Never put the passcode or its check in this public repository.** The goals on GitHub are protected by the private repository and the access token.

## Signing in
Goals sync through GitHub. The account only hands a new device its connection: `{ owner, repo, token }`, encrypted on the device with AES-GCM and a key made from the password (PBKDF2, 600,000 rounds), in the signed-in user's `user_metadata.resolutions`. No tables or migrations were added to Lexium's project. The publishable key in `account.js` is public by design. A changed password means signing in once more on a device that still syncs.

## Connected apps
A goal can take its progress from another app instead of typed updates (`goal.source` holds a metric id).
- **Personal Bests:** `data/personal-bests.json` and `strava/runs.json` in the private `personal-bests-tracker` repository
- **Oakey LTM:** `ltm/state.json` in the private `ltm-data` repository, and `ltm/toggl.json`, which an hourly job there fills with new Toggl sessions. Language hours also need the Toggl history built into LTM's page (`const DATA = …`), read from `/oakey-ltm/index.html` on this same web address. If LTM changes how it stores that line, update `readHistory`.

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
