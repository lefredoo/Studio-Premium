# Check-list avant mise en ligne

Note chaque point : fait (avec la preuve), à faire par l'utilisateur, à mesurer après la mise en ligne (par exemple l'INP terrain), ou sans objet (avec la raison). Les points « à faire par l'utilisateur » et « à mesurer après la mise en ligne » sont listés à part, avec leur raison : ils ne comptent ni comme écart ni comme dérogation.

Consigne les tours, les dérogations et le statut `PASS`, `FAIL` ou `OPEN` dans `docs/design/gate.md` (`methode.md`, « Gate de fin » : 3 tours au plus, 5 dérogations au plus, motif d'au moins 12 caractères).

## Sécurité
- [ ] En-têtes : `Content-Security-Policy`, `Strict-Transport-Security`, `Referrer-Policy`, `Permissions-Policy`, `X-Content-Type-Options`.
- [ ] Formulaires en POST vers une fonction serveur du site, avec validation côté serveur, anti-spam et limite de débit.
- [ ] Aucune clé côté navigateur.
- [ ] Si le JavaScript échoue, le formulaire ne met aucune donnée dans l'URL.

## RGPD
- [ ] Mentions légales et politique de confidentialité, relues par l'utilisateur.
- [ ] Consentement si un outil de mesure dépose des cookies.
- [ ] Finalité et durée de conservation des données des formulaires.

## SEO
- [ ] `title`, description, canonical, Open Graph, JSON-LD utile.
- [ ] `sitemap.xml` et `robots.txt`.
- [ ] `noindex` en préproduction, retiré en production.
- [ ] Aucun texte d'attente.

## Accessibilité (WCAG 2.2 AA, skill `accesslint-audit`)
- [ ] Contraste, navigation au clavier, focus visible.
- [ ] Lien d'évitement, un seul H1, textes alternatifs.
- [ ] Mouvement réduit respecté.
- [ ] `:focus-visible` sur chaque élément interactif, jamais de `outline: none` sans remplacement (WCAG 2.4.7).
- [ ] Messages d'état (envoi, résultats, erreurs) annoncés sans déplacer le focus : `role="status"` ou `aria-live` (WCAG 4.1.3).
- [ ] Chiffres comparés ou qui changent en `font-variant-numeric: tabular-nums` ; titres en `text-wrap: balance`.
- [ ] Formulaires : `vitrine.md`, « États ».

## Performance
- [ ] Lighthouse (skill `web-perf`), mobile et bureau.
- [ ] LCP ≤ 2,5 s ; INP ≤ 200 ms ; CLS ≤ 0,1.
- [ ] Budgets de poids, polices, requêtes, FCP, TBT et TTFB de `vitrine.md`.
- [ ] Images AVIF ou WebP ; vidéo avec `preload="metadata"`, affiche et source mobile.

## Licences
- [ ] Polices (OFL ou licence achetée).
- [ ] Images, vidéos, modèles et sorties d'IA (`docs/design/medias.md`).
- [ ] Bibliothèques, dont la licence GSAP du moment.
- [ ] Images d'attente remplacées.

## Finitions
- [ ] Tells visuels (`tells.md`) et de copie (`copy.md`) passés ; chaque exception a sa raison.
- [ ] Liens valides, page 404, URL sans `.html`.
- [ ] 375, 768 et 1280 px vérifiés page par page.
