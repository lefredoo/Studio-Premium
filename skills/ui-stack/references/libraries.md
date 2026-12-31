# Bibliothèques et ressources UI

Statut : **[vérifié]** = confirmé sur la source officielle ; **[à confirmer]** = non revérifié ; **[à tester]** = pas encore essayé.

| Ressource | Rôle | Usage | Statut |
|---|---|---|---|
| shadcn/ui | Composants de base (code copié dans le projet) | Toujours, base | [vérifié] |
| Tailwind CSS | Style, tokens | Toujours | [vérifié] |
| Motion (ex-Framer Motion) | Animations d'interface React | Transitions, layout, gestes | [vérifié] |
| GSAP (+ ScrollTrigger) | Animations complexes, défilement | Sites scroll-driven (avec `scroll-craft`) | [à confirmer] |
| 21st.dev | Catalogue de composants à copier | Inspiration / blocs prêts, à adapter aux tokens | [à confirmer] |
| Magic UI | Composants animés (React/Tailwind) | 1–2 épices | [à confirmer] |
| React Bits | Effets et composants animés, **React uniquement** | 1–2 épices | [vérifié] |
| Uiverse | Micro-éléments (boutons, loaders…) | Détail ponctuel | [à confirmer] |
| design-taste-frontend (Taste Skill) | Direction visuelle, création de DESIGN.md ; Node 22+ et Chrome requis | Début de projet / page | [vérifié] |
| fluid-functionalism | Interfaces fonctionnelles fluides | Applications | [vérifié] |
| unslop | Détection/correction du look « IA » | Audit et finition | [vérifié] |
| impeccable | Qualité et finitions de design (support Kiro non officiel) | Finitions | [vérifié] |
| better-ui, improve-animations | Détails d'interface, animations | Finitions | [à tester] |
| scroll-craft | Sites à défilement animé | Sites scroll-driven | [vérifié] |

## Règles d'usage
- Une bibliothèque d'effets = copier le composant, le rebrancher sur **nos tokens** (couleurs, rayon, durées), supprimer le reste.
- Vérifier la licence avant de copier un composant d'un catalogue.
- Peser le coût : chaque effet ajoute du JS ; contrôler le poids de la page après ajout.
