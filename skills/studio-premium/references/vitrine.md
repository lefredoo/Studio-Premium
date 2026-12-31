# Règles vitrine

## Composition
- 2 familles de polices au plus, auto-hébergées, licence vérifiée (OFL par exemple), échelle de tailles cohérente.
- Grille et rythme réguliers.
- Un hero avec une entrée marquée ; un ou deux moments signature par page, pas davantage.
- Un seul H1 par page, lien d'évitement, repères (`header`, `main`, `footer`).

## Mouvement et robustesse
- Les animations (GSAP et ScrollTrigger, ou CSS) servent le contenu. GSAP est gratuit depuis le 30/04/2025, usage commercial inclus (https://gsap.com/community/standard-license/) ; version exacte, servie par le site.
- Tokens de motion (durées, courbes) dans `DESIGN.md`, View Transitions et mouvement réduit : `motion.md`, « Mouvement web ». En mouvement réduit, un fondu à la place du déplacement.
- Respecter `prefers-reduced-motion` et `Save-Data` : pas de vidéo ni de 3D téléchargée dans ces cas.
- Le contenu reste lisible et utilisable sans JavaScript et sans WebGL.
- La 3D et la vidéo ont un repli statique (image), y compris si WebGL échoue.
- Pas de boucle d'animation permanente hors écran.
- Polices et bibliothèques servies par le site, sans CDN tiers.

## Budgets de performance
- LCP ≤ 2,5 s ; INP ≤ 200 ms ; CLS ≤ 0,1.
- Images en AVIF ou WebP, dimensions déclarées.
- Vidéo : `<video src>` avec `preload="metadata"`, image d'affiche et source mobile. Jamais chargée entière en blob.

## Contenu
- Textes réels issus du brief. Aucun témoignage, logo client ou chiffre inventé.
- Aucun texte d'attente à la mise en ligne.
- Images d'attente (Unsplash, Pexels) seulement si nécessaire, et remplacées avant la mise en ligne.
