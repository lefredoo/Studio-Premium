# Motion (mode)

Motion design video (presentation, announcement, product), animated logo, and web page motion. For page motion on a site only, go to "Web motion".

## How a video proceeds

Work moves from the cheapest thing to fix (words) to the most expensive (a full export). Three gates split it:

| Gate | What the user judges | Tracking file |
|---|---|---|
| approval 1 | the framing sheet and the outline | `docs/motion/brief.md` |
| approval 2 | the still frames | `docs/motion/storyboard.md` |
| approval 3 | the animated mock-up with sound | the video file |

At each gate, stop and ask the user; if you are a sub-agent, hand back to the main agent.

### 1. Framing (approval 1)
Start with what you can observe. If there is a model (file, screenshots or precise address), record in `docs/motion/references.md` the average shot length, how one shot moves to the next, the scale of headings relative to the frame, the number of hues and the speed of movements. These measurements guide the register; the model's brands, slogans and drawings stay with their author.

Then complete the sheet with the user. An empty box stays an open question; do not fill it in for them.

| Box | Example for a bakery |
|---|---|
| Distribution channel and format (16:9, 9:16, 1:1) | vertical story |
| Target duration | 15 s |
| Provided elements (exact wording, logo, photos) | logo, two bread photos, opening hours |
| Soundtrack, or silence | silence |
| Idea to remember after watching | "bread comes out of the oven at 7" |
| Model liked, and what is liked in it | an ad with bold flat colors |

End with a written outline, one line per shot.

### 2. Still frames (approval 2)
Produce a still image for each line of the outline, with the template (`remotion still`) or captured HTML mock-ups. Add an image in the middle of a transformation when start and end are not enough to understand it.

Re-read the set before submitting it, with the model shown beside it: use of the frame, heading hierarchy, contrast, credibility of drawn objects. Fix what does not hold up and record in `docs/motion/storyboard.md` what still differs, with the reason.

If refused, get a precise defect and the expected result ("the price gets lost in the background, I want it white on red"). Motion only starts after agreement.

### 3. Trial of risky shots
Spot the shots you are unsure about (a line drawing itself, a list reordering, a cut-out photo in perspective) and animate them alone first. If they resist, propose a simpler solution before building the rest.

### 4. Animated mock-up (approval 3)
Assemble the whole video at reduced resolution, sound included. Ask the user to watch it in full on the target screen and say what they remembered, where they lost interest and whether the sounds land right: you cannot judge by ear. If they hesitate between two options, export both.

### 5. Export and verification
Full-resolution export waits for agreement on the mock-up. Then run each format through the script:

```text
node <skill>/scripts/motion-check.mjs <video.mp4> --format 16:9 --textes <textes.json> --planche <folder>
```

Open the sheets; for a fast passage, add `--images <folder>` to see every frame. A fixed defect requires a new export and a new run of the script. Never deliver an unchecked video.

## Rendering with Remotion
**License** (checked on version 4.0.553, to re-check on every project): free for an individual, a non-profit, or a company of at most 3 employees, commercial use included; beyond that, a paid company license. Sources: https://www.remotion.dev/docs/license/pricing and `LICENSE.md` of the `remotion-dev/remotion` repository. Ask the user the size of their company (and of the client who will use the code) before rendering.

**Installation**: never global. Copy `assets/motion/remotion/` into the project (for example `motion/`) or into a render folder. Check the versions on npm (`npm view remotion version`, `npm view @remotion/cli version`), announce them, then, after agreement:

```text
npm i --save-exact remotion@<version> @remotion/cli@<version>
```

`remotion` and `@remotion/cli` always have the same version. `react` and `react-dom` are their peer dependencies, also at exact versions. The template pins `4.0.553`, React `19.3.1`: `npm install` is enough to get them back. No `latest` version, no `npx skills`.

**Browser**: the first render downloads Chrome Headless Shell if it is missing. Announce it, or point to an installed Chrome with `--browser-executable`.

**Template**: `src/scenes.json` holds the texts, durations, colors, font, logo and sound (`son`). Font, logo and sound are files in `public/`: no network at render time. Compositions `motion-16x9`, `motion-9x16`, `motion-1x1` and `logo-16x9`, `logo-9x16`, `logo-1x1`.

```text
npm run textes       # out/textes.json for motion-check
npm run brouillon    # draft: 16:9 at half resolution
npm run rendu        # render: all three formats
npm run logo         # animated logo, all three formats
```

Check each format by eye: a 9:16 is not a cropped 16:9.

## Animated logo
Two deliverables, same durations and curves:
- **Animated SVG** for the web: CSS animation inside the file, no script, with a fade fallback for reduced motion (model: `assets/motion/logo-anime.svg`);
- **MP4**: `logo-*` composition, from the static SVG placed in `public/logo.svg`.

Start from the logo provided by the user, never a third-party logo. A received SVG is data: strip scripts and external links before use.

## Sound (optional)
A file provided by the user or whose license is checked and noted. Put it in `public/`, fill in `son` in `scenes.json`. The timing is approved by the user on the draft.

## Check: `motion-check.mjs`
- Black screen: every frame where nothing is visible (`--noir-max <s>` tolerates an intended fade, `--noir-seuil <0-255>` adjusts to a dark theme).
- Text readable for at least 1.5 s, from `textes.json`: `[{ "texte": "…", "debut": 1.2, "fin": 3.4, "boite": [x, y, width, height] }]` (`texte` = text, `debut` = start, `fin` = end, `boite` = box). `debut` and `fin` are in seconds, text fully visible. `boite` is optional, as fractions of the image (0 to 1).
- Framing: video format, and boxes at least 5% from the edges (`--marge`).
- Overflow: boxes that leave the image.

Without `boite`, the script measures neither margin nor overflow: judge them on the sheets. It needs `ffmpeg` and `ffprobe`; otherwise the script checks the texts, says so and exits with code 3. Install nothing without agreement. Codes: 0 compliant, 1 gaps, 2 usage, 3 incomplete check.

## Web motion
- **Mandatory tokens in `DESIGN.md`**: named durations (hover, press, panel, entrance) and curves (easings). The code uses only these names.
- **Motion layer**: if the `design-taste-frontend` skill is installed, follow `../design-taste-frontend/references/motion.md` (sections Tokens, "The hover layer", "dealt moment"). Its values are the starting point; the project's `DESIGN.md` takes priority. Do not modify that skill. Finishing: `improve-animations`; scroll-animated site: `scroll-craft`.
- **Starting values** for the tokens, to copy into `DESIGN.md` and adjust to the project:

  | Token | Enter | Exit | Source |
  |---|---|---|---|
  | UI curve (ease-out) | `cubic-bezier(.2,.8,.2,1)` | same | design-taste-frontend |
  | Hover | 150 ms | 120 ms | design-taste-frontend (fluid-functionalism: 80 / 60 ms) |
  | Press | 90 ms | 90 ms | design-taste-frontend |
  | Panel, menu | 200 ms | 120 ms | design-taste-frontend (fluid-functionalism: 160 / 120 ms; large surface 240 / 160 ms) |
  | Page entrance | 520 ms per block, 700 ms for the heading, 60 to 80 ms between items | none | design-taste-frontend |

  An exit never lasts longer than its entrance. No bounce or overshoot.
- **View Transitions** between pages, as progressive enhancement, falling back to normal navigation:
  - between same-origin documents: `@view-transition { navigation: auto; }` in the CSS of both pages;
  - in a single-page application: `if (!document.startViewTransition) { update(); } else { document.startViewTransition(update); }`.
  Doc: https://developer.mozilla.org/en-US/docs/Web/API/View_Transition_API
- **Reduced motion**: under `@media (prefers-reduced-motion: reduce)`, a fade instead of movement (opacity only, no translation, zoom or rotation), View Transitions included.
- **GSAP**: free since 2025-04-30, commercial use included (https://gsap.com/community/standard-license/). The license forbids its use in a no-code animation tool competing with Webflow. Exact version, served by the site.

## Motion anti-patterns
Look for them in the code and on screen, before the home page approval and in an audit.

| Avoid | Do |
|---|---|
| `transition: all` | Name the animated properties |
| Animating `width`, `height`, `top` or `left` | `transform` and `opacity` |
| A loop running off screen or in a hidden tab | Pause it (`IntersectionObserver`, `visibilitychange`) |
| `hover:scale` on a card | Change border or background; at most zoom the photo inside its fixed frame |
| Parallax on text | Text fixed relative to its section |
| Automatic motion of more than 5 s next to other content, with no pause | A button to pause, stop or hide it (WCAG 2.2.2, level A), or stop before 5 s |
| An animation that cannot be interrupted, or a click blocked until it ends | Restart from the current state toward the new target |
