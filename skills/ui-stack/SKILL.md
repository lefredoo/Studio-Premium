---
name: ui-stack
description: Choose the UI stack (components, animation, fonts, effects) and the design skills to combine so that an interface does not look like an AI-generated app. Load it before designing or redesigning a page, a component or a site.
---

# ui-stack — recipes, ingredients, spices

A "cheap" interface almost always comes from three things: defaults nobody chose (fonts, purple gradients, rounded cards everywhere), libraries mixed without a rule, and animations added without intent. This skill requires an explicit choice.

## Procedure (in order)
1. **Read the project's `DESIGN.md`** (or create it with the `design-taste-frontend` skill if it does not exist). It sets: visual direction, palette, type, spacing, radius, tone. Nothing below contradicts it.
2. **Choose the recipe** for the type of deliverable (table below).
3. **Lay the base** (ingredients) for the deliverable: static showcase site = HTML, CSS and JS; React app = shadcn/ui components + Tailwind. An existing project keeps its stack. In both cases: tokens in the CSS, a single type scale, a single spacing scale.
4. **Add at most 1 or 2 "spices"** per page (background effect, animated text, decorative micro-component). Each spice must answer: "what message does it carry?". With no answer, remove it.
5. **Finish** with `better-ui` and `improve-animations` (details, states, transitions), then `unslop` as the final audit.

## Recipes
| Deliverable | Base | Skills to combine (one at a time, never all) |
|---|---|---|
| Application / dashboard | shadcn/ui + Tailwind | `design-taste-frontend` (direction) → `fluid-functionalism` (states, feedback) → `better-ui` |
| Showcase site / landing page | static: HTML/CSS/JS; React app: shadcn/ui + Tailwind; + 1 spice | `design-taste-frontend` → `impeccable` (finishing) → `unslop` |
| Scroll-animated site | showcase base + scroll engine | `scroll-craft` (+ `improve-animations`) |
| Redesign of an existing UI | keep the project's base | `unslop` (diagnosis) → `impeccable` or `better-ui` |
| Micro-interactions only | what exists | `improve-animations` |
| Polished or premium site (showcase, dashboard, rebuild, audit) | per ui-stack | `studio-premium` (drives the others) |

The "Polished or premium site" row only applies if `studio-premium` is not already loaded. When `studio-premium` is the caller, take the recipe for the deliverable and do not go back to it.

## Ingredients (base, always)
- **Components** (React app): shadcn/ui (the code lives in the project, so it can be changed); do not stack two complete component libraries. A static showcase site is written in semantic HTML, without a component library.
- **Style**: tokens (colors, radii, shadows) defined once, as CSS variables or with Tailwind. No repeated arbitrary values.
- **Type**: at most one family for headings and one for body text. Never the system default font or Inter without a deliberate choice; check loading (`font-display`, subsets).
- **Icons**: a single set, consistent size and stroke.
- **Motion**: 150–300 ms durations for the interface, chosen easing curves, `prefers-reduced-motion` respected.

## Spices (at most 1–2 per page) — see `references/libraries.md`
Animated backgrounds, animated text, hover effects, micro-components. They serve the hierarchy, not decoration.

## "Cheap AI" signals to refuse
default purple/blue gradient; identical cards in a 3-column grid with an icon; shadows and blur everywhere; emoji as icons; "Revolutionize…" headings; uniform rounded corners; entrance animations on every block; weak contrast; everything centered; dark mode that is only an inversion; missing empty, loading and error states.

## Compatibility rules
- React Bits and most effect libraries are **React only**: not for Astro/Vue without a React island.
- One animation engine per project (Motion **or** GSAP, not both without a reason).
- If a design skill contradicts `AGENTS.md`/`CLAUDE.md`/`DESIGN.md`, those files win.
- After any visual change: run the design audit (`audit-design`) locally if the interface is running.
