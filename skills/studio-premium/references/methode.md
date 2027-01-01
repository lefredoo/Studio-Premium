# Method

How to go from an approved brief to finished pages.

## Before the first line of code
Check that you have at hand:
- the brief: what the organization does, its visitors, the action expected from them;
- the real facts to display: offer, contact details, references, figures;
- the `DESIGN.md`, which decides colors, typefaces, spacing and layout;
- the chosen references and the detail that will make this site recognizable.

A missing fact is asked for. Fabricate no testimonial, client or statistic: leave a visible marker and list it at delivery. With no indication about pages, propose home, about, services and contact.

## Build order
1. The home page alone, starting with the first screen: it sets the tone and the level of finish for the rest.
2. Desktop and mobile screenshots, then the user's agreement.
3. The other pages, with the same tokens and the same components.

## What separates a crafted site from a template
- A chosen typography and a hierarchy read at a glance.
- Blocks whose shape follows the content. The "banner, three cards, reviews, questions" sequence is not a default plan.
- Backgrounds and compositions that vary from one section to the next, within the limits of `DESIGN.md`.
- Careful states: hover, focus, loading, error.
- Light pages, comfortable on a phone.

## Animation
Every movement must have a role: guide the eye, confirm an action, link two states. If it has none, remove it. CSS is often enough; GSAP and ScrollTrigger serve scroll-linked sequences. Content stays visible and readable without animation.

Temporary photos from free stock libraries are allowed for lack of better: note each one and replace them before going live.

## Fixing
- Start from a screenshot and a precise defect, for example "at 375 px, the Contact section heading overflows its frame".
- One section at a time, with a new screenshot after each fix.
- When decorative additions pile up, go back to `DESIGN.md` and remove.

## Widths to check
375, 768 and 1280 px on every page: margins, overflow, overlaps, size of touch areas, unwanted horizontal scrolling.

## Final gate, with bounded rounds
Before declaring a site or a dashboard finished, go through `checklist-mise-en-ligne.md` and record the result in the project's `docs/design/gate.md`. Audit mode, being read-only, has no gate.

- **Round**: one pass of the checks over a version of the pages or of the waivers that has changed. **At most 3 rounds**; fix between two rounds.
- **Waiver**: an accepted gap or a false positive, written with the item concerned, where it is and a reason of at least 12 characters. **At most 5**; beyond that, fix instead of waiving.
- **Status**:
  - `PASS`: every item is compliant, not applicable, waived, "to be done by the user" or "to be measured after launch" (field INP, for example). These last two cases are listed separately, with their reason, and count neither as a gap nor as a waiver;
  - `OPEN`: gaps or unverified items remain and at least one round is left;
  - `FAIL`: gaps remain after the 3rd round, or there are more than 5 waivers.
- On `FAIL`, stop fixing, list what remains and ask the user. Never present an `OPEN` or a `FAIL` as finished.

```markdown
# Gate
Status: OPEN; round 1 of 3
| Round | Date | Open gaps |
|---|---|---|
## Waivers (0 of 5)
| Item | Where | Reason |
|---|---|---|
## Open and unverified gaps
```

Principle taken from design-taste-frontend (MIT).

## Limits
- A reference gives a register. Reproduce neither the page nor the identity of a brand.
- Promise neither market value for the result nor human origin.
- Disable no protection of the tool to go faster.
- Hosting, domain name and production release stay with the user.
- The legal notices you write are drafts to be reviewed.
- Prefer addresses without `.html`.
