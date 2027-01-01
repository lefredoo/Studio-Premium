# UI libraries and resources

Status: **[verified]** = confirmed on the official source; **[to confirm]** = not re-checked; **[to try]** = not tried yet.

| Resource | Role | Use | Status |
|---|---|---|---|
| shadcn/ui | Base components (code copied into the project) | Always, base | [verified] |
| Tailwind CSS | Style, tokens | Always | [verified] |
| Motion (formerly Framer Motion) | React interface animations | Transitions, layout, gestures | [verified] |
| GSAP (+ ScrollTrigger) | Complex animations, scrolling | Scroll-driven sites (with `scroll-craft`) | [to confirm] |
| 21st.dev | Catalog of copyable components | Inspiration / ready blocks, to adapt to the tokens | [to confirm] |
| Magic UI | Animated components (React/Tailwind) | 1–2 spices | [to confirm] |
| React Bits | Animated effects and components, **React only** | 1–2 spices | [verified] |
| Uiverse | Micro-elements (buttons, loaders…) | Occasional detail | [to confirm] |
| design-taste-frontend (Taste Skill) | Visual direction, DESIGN.md creation; Node 22+ and Chrome required | Start of a project / page | [verified] |
| fluid-functionalism | Fluid functional interfaces | Applications | [verified] |
| unslop | Detecting/fixing the "AI" look | Audit and finishing | [verified] |
| impeccable | Design quality and finishing (unofficial Kiro support) | Finishing | [verified] |
| better-ui, improve-animations | Interface details, animations | Finishing | [to try] |
| scroll-craft | Scroll-animated sites | Scroll-driven sites | [verified] |

## Rules of use
- An effects library = copy the component, rewire it to **our tokens** (colors, radius, durations), delete the rest.
- Check the license before copying a component from a catalog.
- Weigh the cost: every effect adds JS; check the page weight after adding it.
