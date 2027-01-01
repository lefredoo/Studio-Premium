# Visual "AI" tells

Signs that a page was generated without a design decision. Run it **before the home page approval** and **during an audit**, on desktop and mobile screenshots.

A single sign proves little; their accumulation counts. The brief or the `DESIGN.md` may ask for one of these choices: then note the reason. Otherwise, apply the fix. For text, see `copy.md`; for motion, `motion.md`, "Motion anti-patterns".

## Colors and surfaces
| Observable sign | Fix |
|---|---|
| Purple-to-blue or pink gradient on backgrounds, buttons or cards | A solid background taken from `DESIGN.md`; the accent only where it points at something |
| Heading, figure or logo filled with a gradient | Solid color; size and weight make the hierarchy |
| Colored glow around a button or card, blurry blobs in the background | Remove them; depth comes from a soft offset shadow or a hairline |
| Frosted glass used as decoration | Solid surface; blur only if it helps reading over an image |
| Thick color band on a single side of cards or alerts | Discreet full border, tinted background or an icon that says the type |
| Accent everywhere, nothing stands out | One accent, once or twice per screen |
| Neutral grey, default font and one brand-colored button | Palette and typefaces chosen from the product's world |

## Typography
| Observable sign | Fix |
|---|---|
| Small letter-spaced uppercase label above every heading | Delete it; the heading is enough |
| Italic or colored words in headings to look nice | Heading in a single ink |
| Monospace font to "look technical" | Keep it for code, data and measurements |
| Many sizes and weights on the same screen | A few steps of a scale, two or three weights |

## Icons and ornaments
| Observable sign | Fix |
|---|---|
| Emoji or Unicode characters as icons | A single icon set, same stroke and size, or no icon |
| Sparkle icon for anything AI-related | Remove it or show what the feature produces |
| "New", "Pro", "Beta" pills scattered everywhere | At most one discreet badge, and only if it informs |
| Section numbers 01, 02, 03 with no real order | Remove them; number the steps that really follow each other |

## Layout
| Observable sign | Fix |
|---|---|
| Centered hero: pill, heading, subheading, two or three buttons, image below | A composition that starts from the content (unequal columns, large real image); one primary action |
| Grid of identical icon, title, sentence cards | Shape follows content: list, table, captioned image, long text |
| Cards inside cards | A single container level; group with space |
| Band of big numbers with small labels | Each real figure inside the sentence it proves; otherwise nothing |
| All sections with the same template and rhythm | Vary with the material, within the limits of `DESIGN.md` |
| Random spacing, groups poorly separated | A spacing scale; tight within a group, wide between groups |
| Modal window for a simple task | Inline content or a page |

## Visuals
| Observable sign | Fix |
|---|---|
| 3D blobs, shiny spheres or a nebula in the hero | Real photo or the product's actual interface |
| Robot, glowing brain or circuits to illustrate AI | Show the result obtained |
| Fake text, buttons or logo inside an image | Real text in HTML, image without text |
| Fake charts, rings or grey rectangles instead of content | Real data or nothing |

## Motion
| Observable sign | Fix |
|---|---|
| Pulsing dots or breathing glows on things that are not live | Static element |
| The same reveal on every section | One signature moment; the rest is already there |
| Bounces and overshoots on controls | An ease-out curve (`motion.md`) |

---

List: inspired by unslop, by Damir Sokolovsky (@heydamir), https://heydamir.design/unslop, CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), reworded and adapted. Keep this credit in copies. Additional ideas: impeccable (Apache-2.0).
