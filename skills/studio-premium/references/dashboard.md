# Dashboard rules

Component references: shadcn blocks (https://ui.shadcn.com/blocks/dashboard), `fluid-functionalism` skill.

## Before drawing
For each role (user, admin): the tasks, the data, the actions, how often they are used. A view answers one task.

## Tables
NN/g guide (https://www.nngroup.com/articles/data-tables/). A table must let people find a row, compare rows, view or edit a row, act on several rows.
- Tabular figures aligned right; text aligned left.
- Fixed header; identifying first column.
- `aria-sort` on the sorted column.
- Sort and filters kept (URL or preference) after navigation and reload.
- On mobile: priority columns or explicit horizontal scrolling.

## States
Every view has its empty state (with the next action), loading state (skeleton in the shape of the content) and error state (cause and way out). Design them with the view, not after. Forms and messages: `showcase.md`, "States".

## Surface details
The rules of `showcase.md`, "Surface details", apply: nested radius (outer = inner + padding + border), thin outline on photos, hover under `@media (hover: hover)`, `overscroll-behavior: contain` in dialogs, drawers and menus.

## If the stack is React or Next.js
- Import from the precise module, without "barrel" files (`index`) that pull in everything.
- Load charts on demand (`next/dynamic` or `React.lazy`).
- Defer third-party scripts (analytics, chat) until after hydration.
- `content-visibility: auto` with `contain-intrinsic-size` on long lists.

Details: `vercel-react-best-practices` skill (MIT).

## Interface
- Side navigation; density suited to the role, admin denser.
- Data viz: prefer position and length (dots, bars, lines) over angles and areas; explicit legends and units; color is never the only cue.
- Light and dark themes tuned and checked separately.
- Touch targets of at least 24 × 24 px (WCAG 2.2, 2.5.8, level AA); 44 px as the house choice.
- INP ≤ 200 ms (web.dev): pagination or virtualization for large volumes.

## Security
- Destructive actions are confirmed and name their target.
- User and admin roles are separated in the interface **and** enforced server-side on every request. Hiding a button protects nothing.
- No key and no other user's data sent to the browser.
