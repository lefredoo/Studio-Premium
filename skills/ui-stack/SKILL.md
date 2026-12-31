---
name: ui-stack
description: Choisir la pile UI (composants, animation, polices, effets) et les skills de design à combiner pour qu'une interface ne ressemble pas à une app générée par IA. À charger avant de concevoir ou redessiner une page, un composant ou un site.
---

# ui-stack — recettes, ingrédients, épices

Une interface « cheap » vient presque toujours de trois choses : des valeurs par défaut non choisies (polices, dégradés violets, cartes arrondies partout), un mélange de bibliothèques sans règle, et des animations ajoutées sans intention. Ce skill impose un choix explicite.

## Procédure (dans l'ordre)
1. **Lire `DESIGN.md`** du projet (ou le créer via le skill `design-taste-frontend` s'il n'existe pas). Il fixe : direction visuelle, palette, typo, espacements, rayon, ton. Rien de ce qui suit ne le contredit.
2. **Choisir la recette** selon le type de livrable (tableau ci-dessous).
3. **Poser la base** (ingrédients) selon le livrable : vitrine statique = HTML, CSS et JS ; application React = composants shadcn/ui + Tailwind. Un projet existant garde sa pile. Dans les deux cas : tokens dans le CSS, une seule échelle typographique, une seule échelle d'espacement.
4. **Ajouter au plus 1 à 2 « épices »** par page (effet d'arrière-plan, texte animé, micro-composant décoratif). Chaque épice doit répondre à : « quel message cela porte-t-il ? ». Sans réponse, on la retire.
5. **Finir** avec `better-ui` et `improve-animations` (détails, états, transitions), puis `unslop` en audit final.

## Recettes
| Livrable | Base | Skills à combiner (un à la fois, jamais tous) |
|---|---|---|
| Application / tableau de bord | shadcn/ui + Tailwind | `design-taste-frontend` (direction) → `fluid-functionalism` (états, feedback) → `better-ui` |
| Site vitrine / landing | statique : HTML/CSS/JS ; app React : shadcn/ui + Tailwind ; + 1 épice | `design-taste-frontend` → `impeccable` (finitions) → `unslop` |
| Site à défilement animé | base de la vitrine + moteur de scroll | `scroll-craft` (+ `improve-animations`) |
| Redesign d'une UI existante | garder la base du projet | `unslop` (diagnostic) → `impeccable` ou `better-ui` |
| Micro-interactions seules | l'existant | `improve-animations` |
| Site soigné ou premium (vitrine, dashboard, refonte, audit) | selon ui-stack | `studio-premium` (pilote les autres) |

La ligne « Site soigné ou premium » ne vaut que si `studio-premium` n'est pas déjà chargé. Quand c'est `studio-premium` qui t'appelle, prends la recette du livrable et ne reviens pas à lui.

## Ingrédients (base, toujours)
- **Composants** (app React) : shadcn/ui (le code est dans le projet, donc modifiable) ; ne pas empiler deux bibliothèques de composants complètes. Une vitrine statique s'écrit en HTML sémantique, sans bibliothèque de composants.
- **Style** : tokens (couleurs, rayons, ombres) définis une fois, en variables CSS ou avec Tailwind. Pas de valeurs arbitraires répétées.
- **Typo** : une famille pour les titres, une pour le texte, au plus. Jamais la police par défaut du système ou Inter sans choix assumé ; vérifier le chargement (`font-display`, sous-ensembles).
- **Icônes** : un seul jeu, taille et épaisseur cohérentes.
- **Mouvement** : durées 150–300 ms pour l'interface, courbes d'accélération choisies, `prefers-reduced-motion` respecté.

## Épices (au plus 1–2 par page) — voir `references/libraries.md`
Arrière-plans animés, textes animés, effets de survol, micro-composants. Elles servent la hiérarchie, pas la décoration.

## Signaux « cheap IA » à refuser
dégradé violet/bleu par défaut ; cartes identiques en grille de 3 avec icône ; ombres et flous partout ; emojis comme icônes ; titres « Révolutionnez… » ; coins arrondis uniformes ; animations d'entrée sur chaque bloc ; contrastes faibles ; centrage de tout ; mode sombre qui n'est qu'une inversion ; états vides, chargement et erreur absents.

## Règles de compatibilité
- React Bits et la plupart des bibliothèques d'effets sont **React uniquement** : pas pour Astro/Vue sans îlot React.
- Un moteur d'animation par projet (Motion **ou** GSAP, pas les deux sans raison).
- Si un skill de design contredit `AGENTS.md`/`CLAUDE.md`/`DESIGN.md`, ces fichiers gagnent.
- Après toute modification visuelle : lancer l'audit design (`audit-design`) en local si l'interface tourne.
