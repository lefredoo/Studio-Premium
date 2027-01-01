# Pre-launch checklist

Mark each item: done (with the evidence), to be done by the user, to be measured after launch (field INP, for example), or not applicable (with the reason). Items "to be done by the user" and "to be measured after launch" are listed separately, with their reason: they count neither as a gap nor as a waiver.

Record the rounds, the waivers and the `PASS`, `FAIL` or `OPEN` status in `docs/design/gate.md` (`method.md`, "Final gate": at most 3 rounds, at most 5 waivers, reason of at least 12 characters).

## Security
- [ ] Headers: `Content-Security-Policy`, `Strict-Transport-Security`, `Referrer-Policy`, `Permissions-Policy`, `X-Content-Type-Options`.
- [ ] Forms POST to a server function of the site, with server-side validation, anti-spam and rate limiting.
- [ ] No key in the browser.
- [ ] If JavaScript fails, the form puts no data in the URL.

## GDPR
- [ ] Legal notice and privacy policy, reviewed by the user.
- [ ] Consent if a measurement tool sets cookies.
- [ ] Purpose and retention period of form data.

## SEO
- [ ] `title`, description, canonical, Open Graph, useful JSON-LD.
- [ ] `sitemap.xml` and `robots.txt`.
- [ ] `noindex` in staging, removed in production.
- [ ] No placeholder text.

## Accessibility (WCAG 2.2 AA, `accesslint-audit` skill)
- [ ] Contrast, keyboard navigation, visible focus.
- [ ] Skip link, a single H1, alternative text.
- [ ] Reduced motion respected.
- [ ] `:focus-visible` on every interactive element, never `outline: none` without a replacement (WCAG 2.4.7).
- [ ] Status messages (sending, results, errors) announced without moving focus: `role="status"` or `aria-live` (WCAG 4.1.3).
- [ ] Compared or changing figures in `font-variant-numeric: tabular-nums`; headings in `text-wrap: balance`.
- [ ] Forms: `showcase.md`, "States".

## Performance
- [ ] Lighthouse (`web-perf` skill), mobile and desktop.
- [ ] LCP ≤ 2.5 s; INP ≤ 200 ms; CLS ≤ 0.1.
- [ ] Weight, font, request, FCP, TBT and TTFB budgets of `showcase.md`.
- [ ] AVIF or WebP images; video with `preload="metadata"`, poster and mobile source.

## Licenses
- [ ] Fonts (OFL or purchased license).
- [ ] Images, videos, models and AI outputs (`docs/design/media.md`).
- [ ] Libraries, including the current GSAP license.
- [ ] Placeholder images replaced.

## Finishing
- [ ] Visual tells (`tells.md`) and copy tells (`copy.md`) checked; every exception has its reason.
- [ ] Valid links, 404 page, URLs without `.html`.
- [ ] 375, 768 and 1280 px checked page by page.
