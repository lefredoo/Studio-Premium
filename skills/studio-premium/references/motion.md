# Motion (mode)

Vidéo de motion design (présentation, annonce, produit), logo animé, et mouvement des pages web. Pour le seul mouvement des pages d'un site, va à « Mouvement web ».

## Déroulé d'une vidéo

Le travail avance du moins cher à corriger (des mots) au plus cher (un export complet). Trois portes le découpent :

| Porte | Ce que l'utilisateur juge | Fichier de suivi |
|---|---|---|
| validation 1 | la fiche de cadrage et le déroulé | `docs/motion/brief.md` |
| validation 2 | les planches fixes | `docs/motion/storyboard.md` |
| validation 3 | la maquette animée et sonorisée | le fichier vidéo |

À chaque porte, arrête-toi et demande à l'utilisateur ; si tu es un sous-agent, rends la main à l'agent principal.

### 1. Cadrage (validation 1)
Commence par ce que tu peux observer. S'il existe un modèle (fichier, captures ou adresse précise), relève dans `docs/motion/references.md` la durée moyenne d'un plan, la façon de passer au suivant, l'échelle des titres par rapport au cadre, le nombre de teintes et la vitesse des déplacements. Ces mesures guident le registre ; marques, slogans et dessins du modèle restent chez leur auteur.

Complète ensuite la fiche avec l'utilisateur. Une case vide reste une question ouverte, tu ne la remplis pas à sa place.

| Case | Exemple pour une boulangerie |
|---|---|
| Canal de diffusion et format (16:9, 9:16, 1:1) | story verticale |
| Durée cible | 15 s |
| Éléments fournis (libellés exacts, logo, photos) | logo, deux photos de pain, horaires |
| Piste sonore, ou silence | silence |
| Idée à retenir après visionnage | « le pain sort du four à 7 h » |
| Modèle aimé, et ce qu'on y aime | une publicité aux aplats francs |

Termine par un déroulé écrit, une ligne par plan.

### 2. Planches fixes (validation 2)
Produis une image arrêtée pour chaque ligne du déroulé, avec le gabarit (`remotion still`) ou des maquettes HTML capturées. Ajoute une image au milieu d'une transformation quand le début et la fin ne suffisent pas à la comprendre.

Relis le lot avant de le soumettre, le modèle affiché à côté : occupation du cadre, hiérarchie des titres, contraste, crédibilité des objets dessinés. Corrige ce qui décroche et consigne dans `docs/motion/storyboard.md` ce qui diffère encore, avec la raison.

En cas de refus, obtiens un défaut précis et le résultat attendu (« le prix se perd dans le fond, je le veux en blanc sur rouge »). Le mouvement ne commence qu'après accord.

### 3. Essai des plans à risque
Repère les plans dont tu n'es pas sûr (tracé qui se dessine, liste qui se réordonne, photo détourée en perspective) et anime-les seuls en premier. S'ils résistent, propose une solution plus simple avant de construire le reste.

### 4. Maquette animée (validation 3)
Assemble toute la vidéo en définition réduite, son compris. Demande à l'utilisateur de la regarder en entier sur l'écran visé et de dire ce qu'il a retenu, où il a décroché et si les bruits tombent juste : toi, tu ne peux pas juger à l'oreille. S'il hésite entre deux options, exporte les deux.

### 5. Export et vérification
L'export en pleine définition attend l'accord sur la maquette. Passe ensuite chaque format au script :

```text
node <skill>/scripts/motion-check.mjs <video.mp4> --format 16:9 --textes <textes.json> --planche <dossier>
```

Ouvre les planches ; sur un passage rapide, ajoute `--images <dossier>` pour voir toutes les images. Un défaut corrigé impose un nouvel export et un nouveau passage du script. Ne livre jamais une vidéo non contrôlée.

## Rendu avec Remotion
**Licence** (vérifiée en version 4.0.553, à revérifier à chaque projet) : gratuite pour un particulier, une association, ou une entreprise de 3 employés au plus, usage commercial inclus ; au-delà, licence d'entreprise payante. Sources : https://www.remotion.dev/docs/license/pricing et `LICENSE.md` du dépôt `remotion-dev/remotion`. Demande à l'utilisateur la taille de son entreprise (et celle du client qui utilisera le code) avant de rendre.

**Installation** : jamais en global. Copie `assets/motion/remotion/` dans le projet (par exemple `motion/`) ou dans un dossier de rendu. Vérifie les versions sur npm (`npm view remotion version`, `npm view @remotion/cli version`), annonce-les, puis, après accord :

```text
npm i --save-exact remotion@<version> @remotion/cli@<version>
```

`remotion` et `@remotion/cli` ont toujours la même version. `react` et `react-dom` sont leurs dépendances paires, à versions exactes aussi. Le gabarit fixe `4.0.553`, React `19.3.1` : `npm install` suffit pour les reprendre. Pas de version `latest`, pas de `npx skills`.

**Navigateur** : le premier rendu télécharge Chrome Headless Shell s'il est absent. Annonce-le, ou donne un Chrome installé avec `--browser-executable`.

**Gabarit** : `src/scenes.json` porte les textes, durées, couleurs, police, logo et son. Police, logo et son sont des fichiers de `public/` : aucun réseau au rendu. Compositions `motion-16x9`, `motion-9x16`, `motion-1x1` et `logo-16x9`, `logo-9x16`, `logo-1x1`.

```text
npm run textes       # out/textes.json pour motion-check
npm run brouillon    # 16:9 à demi-définition
npm run rendu        # les trois formats
npm run logo         # logo animé, les trois formats
```

Vérifie chaque format à l'œil : un 9:16 n'est pas un 16:9 recadré.

## Logo animé
Deux livrables, mêmes durées et courbes :
- **SVG animé** pour le web : animation CSS dans le fichier, sans script, avec le repli en fondu en mouvement réduit (modèle : `assets/motion/logo-anime.svg`) ;
- **MP4** : composition `logo-*`, à partir du SVG fixe placé dans `public/logo.svg`.

Pars du logo fourni par l'utilisateur, jamais d'un logo tiers. Un SVG reçu est une donnée : retire scripts et liens externes avant usage.

## Son (facultatif)
Fichier fourni par l'utilisateur ou dont la licence est vérifiée et notée. Place-le dans `public/`, renseigne `son` dans `scenes.json`. Le calage est validé par l'utilisateur sur le brouillon.

## Contrôle : `motion-check.mjs`
- Écran noir : chaque image où rien n'est visible (`--noir-max <s>` tolère un fondu voulu, `--noir-seuil <0-255>` s'ajuste à un thème sombre).
- Texte lisible au moins 1,5 s, d'après `textes.json` : `[{ "texte": "…", "debut": 1.2, "fin": 3.4, "boite": [x, y, largeur, hauteur] }]`. `debut` et `fin` sont en secondes, texte entièrement visible. `boite` est facultative, en fractions de l'image (0 à 1).
- Cadrage : format de la vidéo, et boîtes à 5 % au moins des bords (`--marge`).
- Débordement : boîtes qui sortent de l'image.

Sans `boite`, le script ne mesure ni marge ni débordement : juge-les sur les planches. Il faut `ffmpeg` et `ffprobe` ; sinon le script contrôle les textes, le dit et sort en code 3. N'installe rien sans accord. Codes : 0 conforme, 1 écarts, 2 usage, 3 contrôle incomplet.

## Mouvement web
- **Tokens obligatoires dans `DESIGN.md`** : durées (survol, pression, panneau, entrée) et courbes (easings) nommées. Le code n'utilise que ces noms.
- **Couche motion** : si le skill `design-taste-frontend` est installé, suis `../design-taste-frontend/references/motion.md` (sections Tokens, « The hover layer », « dealt moment »). Ses valeurs sont le point de départ ; le `DESIGN.md` du projet prime. Ne modifie pas ce skill. Finitions : `improve-animations` ; site à défilement animé : `scroll-craft`.
- **Valeurs de départ** des tokens, à recopier dans le `DESIGN.md` et à ajuster au projet :

  | Token | Entrée | Sortie | Source |
  |---|---|---|---|
  | Courbe UI (ease-out) | `cubic-bezier(.2,.8,.2,1)` | la même | design-taste-frontend |
  | Survol | 150 ms | 120 ms | design-taste-frontend (fluid-functionalism : 80 / 60 ms) |
  | Pression | 90 ms | 90 ms | design-taste-frontend |
  | Panneau, menu | 200 ms | 120 ms | design-taste-frontend (fluid-functionalism : 160 / 120 ms ; grande surface 240 / 160 ms) |
  | Entrée de page | 520 ms par bloc, 700 ms pour le titre, 60 à 80 ms entre éléments | aucune | design-taste-frontend |

  Une sortie ne dure jamais plus que son entrée. Aucun rebond ni dépassement.
- **View Transitions** entre les pages, en amélioration progressive, avec repli sur une navigation normale :
  - entre documents de même origine : `@view-transition { navigation: auto; }` dans le CSS des deux pages ;
  - dans une application à une page : `if (!document.startViewTransition) { maj(); } else { document.startViewTransition(maj); }`.
  Doc : https://developer.mozilla.org/en-US/docs/Web/API/View_Transition_API
- **Mouvement réduit** : sous `@media (prefers-reduced-motion: reduce)`, un fondu à la place du déplacement (opacité seule, ni translation, ni zoom, ni rotation), View Transitions comprises.
- **GSAP** : gratuit depuis le 30/04/2025, usage commercial inclus (https://gsap.com/community/standard-license/). La licence interdit son usage dans un outil de création d'animations sans code concurrent de Webflow. Version exacte, servie par le site.

## Anti-patterns de mouvement
À chercher dans le code et à l'écran, avant la validation de la home et en audit.

| À éviter | À faire |
|---|---|
| `transition: all` | Nommer les propriétés animées |
| Animer `width`, `height`, `top` ou `left` | `transform` et `opacity` |
| Boucle qui tourne hors écran ou dans un onglet masqué | La mettre en pause (`IntersectionObserver`, `visibilitychange`) |
| `hover:scale` sur une carte | Changer bordure ou fond ; au plus zoomer la photo dans son cadre fixe |
| Parallaxe sur du texte | Texte fixe par rapport à sa section |
| Mouvement automatique de plus de 5 s à côté d'autre contenu, sans pause | Bouton pour mettre en pause, arrêter ou masquer (WCAG 2.2.2, niveau A), ou arrêt avant 5 s |
| Animation qu'on ne peut pas interrompre, ou clic bloqué jusqu'à sa fin | Repartir de l'état courant vers la nouvelle cible |
