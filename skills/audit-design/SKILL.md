---
name: audit-design
description: Design audit of an interface running locally, with multi-viewport screenshots (mobile, tablet, desktop, light/dark) and objective metrics (overflow, alt, h1, touch targets, fonts, console errors), then findings. Read-only, localhost only.
---

# audit-design

## When
At the request of the user or the main agent, for a design/UX/visual accessibility audit. The application must already be running on `localhost` (you do not start it, you install nothing).

## Steps
1. Ask for the local URL and the pages to cover (at most 3 pages per pass).
2. From the project root, run:
   `node <skill-folder>/scripts/shoot.mjs --url http://localhost:PORT/ [--url …/page] --out .audit/screens [--dark]`
   - The script refuses any non-local URL. It only writes under `.audit/screens/` (screenshots and `metrics.json`).
   - If Playwright is missing: stop and say so ("npm i -D playwright then npx playwright install chromium"); install nothing yourself.
3. Read `metrics.json` first (objective), then open the screenshots **if your model can read images**. Otherwise, say so under "Not verified" and rely only on the metrics and the code.
4. Compare with `DESIGN.md`: does the rendering follow the direction, palette, type, spacing?
5. Reading grid: visual hierarchy; typographic consistency (≤ 2 families, size scale); spacing; contrast; states (hover, focus, empty, loading, error); mobile adaptation; dark mode; animations (useful, `prefers-reduced-motion`); "AI" signals (see the `ui-stack` skill); visible accessibility (labels, focus, targets ≥ 44 px).

## Report
One finding per line: ID, domain "design", severity, confidence, location (screenshot + file:line if identifiable), evidence (metric or screenshot quoted), impact, fix in words. An objective metric (overflow, missing alt) = high confidence; an aesthetic judgement = medium or low confidence.

## Forbidden
Do not fill in forms, do not log in, do not click destructive actions, do not target a remote site, do not modify the project.
