# Changelog

## 0.3.0

- Claude Code plugin marketplace: `.claude-plugin/marketplace.json` and `plugin.json`, one `studio-premium` plugin with the three skills.
- README: installation with `npx skills add`, the Claude Code marketplace, Kiro folder import or `scripts/install.mjs`; skills.sh badge.
- Fixed: the `audit-design` description was invalid YAML, so `npx skills add` skipped that skill.
- Tests for the plugin manifests and the `SKILL.md` frontmatter.

## 0.2.0

- All documentation, code comments and script messages are now in English.

### Changed

Breaking renames of the remaining French names, without aliases:

- `motion-check.mjs` options: `--textes` → `--texts`, `--planche` → `--sheet`, `--images` → `--frames`, `--marge` → `--margin`, `--noir-seuil` → `--black-threshold`, `--noir-max` → `--black-max`.
- `inspire.mjs` and `sources.json`: kind `vitrine` → `showcase` (also in default report and screenshot names).
- Remotion template keys: `texte` → `text`, `debut` → `start`, `fin` → `end`, `boite` → `box`, `couleurs` → `colors` (`fond` → `background`, `texte` → `text`), `police` → `font`, `son` → `sound`, `duree` → `duration`.
- Remotion template scripts and files: `brouillon` → `draft`, `rendu` → `render`, `textes` → `texts`, `outils/textes.mjs` → `tools/texts.mjs`, `out/textes.json` → `out/texts.json`, `out/brouillon-16x9.mp4` → `out/draft-16x9.mp4`.
- Files: `methode.md` → `method.md`, `pieges.md` → `pitfalls.md`, `medias.md` → `media.md` (also the log `docs/design/media.md`), `vitrine.md` → `showcase.md`, `checklist-mise-en-ligne.md` → `launch-checklist.md`, `exemple.html` → `example.html`, `logo-anime.svg` → `animated-logo.svg`.
- Marker of the repository test: `ip-voulue` → `intended-ip`.

### Also in this release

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
