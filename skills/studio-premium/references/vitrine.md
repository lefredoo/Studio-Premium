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
- En laboratoire, sur mobile (seuils « bons » de web.dev : https://web.dev/articles/fcp, https://web.dev/articles/tbt, https://web.dev/articles/ttfb) : FCP ≤ 1,8 s ; TBT ≤ 200 ms ; TTFB ≤ 0,8 s.
- Poids et nombre, par page (valeurs de départ de design-taste-frontend, 1 Ko = 1024 octets) :

  | Ressource | Budget |
  |---|---|
  | Image du hero | < 400 Ko |
  | Chaque autre photo | < 250 Ko |
  | Toutes les images (1440 px de large) | ≤ 1200 Ko ; jamais plus de 2400 Ko |
  | Polices | 2 familles, 4 fichiers, 160 Ko au total |
  | Requêtes | ≤ 60 ; jamais plus de 110 |

  Le film 3D et la vidéo ont leurs propres règles (`film-3d.md`).
- Vidéo : `<video src>` avec `preload="metadata"`, image d'affiche et source mobile. Jamais chargée entière en blob.

## Détails de surface
- Rayons imbriqués : rayon extérieur = rayon intérieur + padding + épaisseur de la bordure. Au-delà d'environ 24 px de padding, les deux rayons se choisissent séparément.
- Photos : contour intérieur de 1 px, `outline: 1px solid rgb(0 0 0 / .1); outline-offset: -1px` (blanc à 10 % en thème sombre), sans teinte.
- Survol uniquement sous `@media (hover: hover)` ; au tactile, `:hover` reste collé après un appui. La variante `hover:` de Tailwind 4 le fait déjà.
- Fenêtres, tiroirs et menus défilants : `overscroll-behavior: contain`, pour ne pas faire défiler la page derrière.

Idées reprises de better-ui (MIT).

## États (communs vitrine et dashboard)
- Tout élément interactif a survol, focus, désactivé si utile, chargement et erreur.
- Formulaire : l'erreur s'affiche à côté de son champ, reliée par `aria-describedby`, et la saisie est conservée.
- À l'envoi avec erreurs, le focus va au premier champ en erreur.
- Le bouton reste actif jusqu'à l'envoi (pas grisé tant que le formulaire est incomplet) ; pendant l'envoi, il montre la progression et bloque le double envoi.
- La confirmation n'apparaît qu'après un envoi réel, confirmé par le serveur ; jamais de succès simulé.
- Un message d'erreur dit le problème et la reprise : « L'envoi a échoué. Vérifiez votre connexion et réessayez. »

## Contenu
- Textes réels issus du brief. Aucun témoignage, logo client ou chiffre inventé.
- Aucun texte d'attente à la mise en ligne.
- Images d'attente (Unsplash, Pexels) seulement si nécessaire, et remplacées avant la mise en ligne.
