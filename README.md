# Facet

A merge-and-build strategy game that runs in the browser and installs as an app.
Merge shapes, plan your board around the next wave, and hold the wall.

## Run it locally

    node tools/serve.js

Then open http://localhost:5173. There is nothing to install or build.

## Files

- `core.js`: game rules and balance
- `ui.js`, `style.css`, `index.html`: visuals and controls
- `sw.js`, `manifest.webmanifest`: offline support and installing
- `tools/simulate.js`: plays the campaign with simulated players to check difficulty
- `tools/make-icons.js`: redraws the app icons
