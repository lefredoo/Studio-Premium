# Changelog

## 0.2.0

- All documentation, code comments and script messages are now in English.
- `node scripts/install.mjs`: installer for Windows, Linux and macOS; backs up any skill it replaces.
- Tests run on Windows, Linux and macOS (CI matrix).
- `film-check.mjs` outputs renamed: view `desktop`, `desktop-masked.png`, `mobile-masked.png`, `sheet.png`. `motion-check.mjs` sheets are named `<video>-sheet-NN.jpg`.
- `tells.md` and `copy.md` references, mandatory before the home page approval and in audits.
- Motion starting values and anti-patterns, 3-round gate, performance budgets, surface details, form states, React and accessibility.

## 0.1.0

First public release.

- `studio-premium` skill: Create, Rebuild, Dashboard, Audit, 3D film and Motion modes.
- `ui-stack` (stack and direction skill choice) and `audit-design` (local screenshots and metrics) skills.
- Scripts: `inspire.mjs`, `serve.mjs`, `media.mjs`, `film-check.mjs`, `motion-check.mjs`.
- `node --test` tests, without any real network call.
