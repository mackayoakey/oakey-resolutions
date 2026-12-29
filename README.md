# Resolutions

A personal goal tracking web app. It is a static site with no backend, served by GitHub Pages from `main`.
Goals are **not** in this repository: they are saved on the device and, when sync is on, in one JSON file (`data/resolutions.json`) in a private repository.

## Files
- `core.js`: goal logic (progress, pace, sub-goals, joining two copies of the data). No screen code.
- `sources.js`: turns data from Personal Bests and Oakey LTM into progress for linked goals. No screen code or network.
- `github.js`: reads and writes the data file, and reads the other apps' files, through the GitHub API
- `app.js`, `index.html`, `styles.css`: the screens
- `sw.js`, `manifest.webmanifest`, `icons/`: install to the home screen, and open offline
- `tests/`: run with `npm test`

## Connected apps
A goal can take its progress from another app instead of typed updates (`goal.source` holds a metric id).
- **Personal Bests:** `data/personal-bests.json` and `strava/runs.json` in the private `personal-bests-tracker` repository
- **Oakey LTM:** `ltm/state.json` in the private `ltm-data` repository. Language hours also need the Toggl history built into LTM's page (`const DATA = …`), read from `/oakey-ltm/index.html` on this same web address. If LTM changes how it stores that line, update `readHistory`.

The sync token must include both repositories. Resolutions only reads them. Progress is copied into the goals file as entries marked `feed`.

## Shipping a change
1. Bump `CACHE` in `sw.js` and `VERSION` in `app.js`. List any new file in `SHELL`.
2. Run `npm test`, and check the screens at phone size (390×844).
3. Merge to `main`. Pages updates in a minute or two.

Other apps share this web address, so storage keys start with `resolutions.` and cache names with `resolutions-`.
