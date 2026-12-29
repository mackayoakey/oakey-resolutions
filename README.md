# Resolutions

A personal goal tracking web app. It is a static site with no backend, served by GitHub Pages from `main`.
Goals are **not** in this repository: they are saved on the device and, when sync is on, in one JSON file (`data/resolutions.json`) in a private repository.

## Files
- `core.js`: goal logic (progress, pace, sub-goals, joining two copies of the data). No screen code.
- `github.js`: reads and writes the data file through the GitHub API
- `app.js`, `index.html`, `styles.css`: the screens
- `sw.js`, `manifest.webmanifest`, `icons/`: install to the home screen, and open offline
- `tests/`: run with `npm test`

## Shipping a change
1. Bump `CACHE` in `sw.js` and `VERSION` in `app.js`. List any new file in `SHELL`.
2. Run `npm test`, and check the screens at phone size (390×844).
3. Merge to `main`. Pages updates in a minute or two.

Other apps share this web address, so storage keys start with `resolutions.` and cache names with `resolutions-`.
