# Showcase site rules

## Composition
- At most 2 font families, self-hosted, license checked (OFL for example), consistent size scale.
- Regular grid and rhythm.
- A hero with a marked entrance; one or two signature moments per page, no more.
- A single H1 per page, skip link, landmarks (`header`, `main`, `footer`).

## Motion and resilience
- Animations (GSAP and ScrollTrigger, or CSS) serve the content. GSAP has been free since 2025-04-30, commercial use included (https://gsap.com/community/standard-license/); exact version, served by the site.
- Motion tokens (durations, curves) in `DESIGN.md`, View Transitions and reduced motion: `motion.md`, "Web motion". With reduced motion, a fade instead of movement.
- Respect `prefers-reduced-motion` and `Save-Data`: no video or 3D downloaded in those cases.
- Content stays readable and usable without JavaScript and without WebGL.
- 3D and video have a static fallback (image), including when WebGL fails.
- No permanent animation loop off screen.
- Fonts and libraries served by the site, without a third-party CDN.

## Performance budgets
- LCP ≤ 2.5 s; INP ≤ 200 ms; CLS ≤ 0.1.
- AVIF or WebP images, dimensions declared.
- In the lab, on mobile (web.dev "good" thresholds: https://web.dev/articles/fcp, https://web.dev/articles/tbt, https://web.dev/articles/ttfb): FCP ≤ 1.8 s; TBT ≤ 200 ms; TTFB ≤ 0.8 s.
- Weight and count, per page (design-taste-frontend starting values, 1 KB = 1024 bytes):

  | Resource | Budget |
  |---|---|
  | Hero image | < 400 KB |
  | Each other photo | < 250 KB |
  | All images (1440 px wide) | ≤ 1200 KB; never more than 2400 KB |
  | Fonts | 2 families, 4 files, 160 KB in total |
  | Requests | ≤ 60; never more than 110 |

  The 3D film and video have their own rules (`film-3d.md`).
- Video: `<video src>` with `preload="metadata"`, poster image and mobile source. Never loaded whole as a blob.

## Surface details
- Nested radii: outer radius = inner radius + padding + border width. Beyond about 24 px of padding, choose the two radii separately.
- Photos: 1 px inner outline, `outline: 1px solid rgb(0 0 0 / .1); outline-offset: -1px` (white at 10% in dark theme), untinted.
- Hover only under `@media (hover: hover)`; on touch, `:hover` stays stuck after a tap. Tailwind 4's `hover:` variant already does this.
- Scrolling dialogs, drawers and menus: `overscroll-behavior: contain`, so the page behind does not scroll.

Ideas taken from better-ui (MIT).

## States (shared by showcase and dashboard)
- Every interactive element has hover, focus, disabled if useful, loading and error.
- Forms: the error shows next to its field, linked with `aria-describedby`, and the input is kept.
- On submitting with errors, focus goes to the first field in error.
- The button stays active until submission (not greyed out while the form is incomplete); while sending, it shows progress and blocks double submission.
- The confirmation only appears after a real submission confirmed by the server; never a simulated success.
- An error message states the problem and the way out: "Sending failed. Check your connection and try again."

## Content
- Real text from the brief. No invented testimonial, client logo or figure.
- No placeholder text at launch.
- Placeholder images (Unsplash, Pexels) only if needed, and replaced before going live.
