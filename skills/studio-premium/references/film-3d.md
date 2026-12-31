# Film 3D (mode optionnel)

Un film piloté par le défilement. À proposer seulement quand le sujet le justifie (marque qui veut un effet fort, objet à montrer sous plusieurs angles) et que l'utilisateur accepte une dépense sur son crédit Modal. Sinon, reste sur le mode Créer ou Refaire.

## Conditions de livraison

| Condition | Comment la tenir | Comment la vérifier |
|---|---|---|
| Défilement libre | Le moteur lit la position et ne la retient ni ne la déplace. Un passage dense (un tableau de tarifs, par exemple) obtient plus de hauteur de page. | Molette, clavier et geste tactile répondent à tout moment, dans les deux sens. |
| Page utilisable sans la vidéo | Titres, explications, images fixes et liens sont écrits dans le HTML, le film s'ajoute par-dessus. | Coupe la vidéo : un visiteur comprend l'offre et peut toujours prendre contact. |
| Dépense vidéo acceptée par un accord chiffré | La demande d'accord porte la somme, par exemple « lancer les plans pour 18 $ ? ». Un « oui » au plan du film ne couvre aucun débit. | La somme acceptée figure dans la conversation avant le premier appel vidéo. |

## Parcours Marque
Le film part du logo que l'utilisateur fournit, jamais de celui d'un tiers. Demande à `media.mjs edit`, logo passé en `--ref`, une version en volume posée dans un décor qui sert la marque. Compare lettres et proportions à l'original avant d'aller plus loin. Compte un plan par message à faire passer, cinq au maximum.

## Parcours Produit
Il faut de vraies photos du produit sous plusieurs angles : on n'invente pas un objet qui existe. Une suite possible : faire apparaître l'objet sur un fond neutre, tourner autour, puis raccorder sur des photos en situation.

`media.mjs mesh` (TRELLIS.2) ne convient qu'à une forme sans cotes, jamais à un produit dont la géométrie compte.

## Direction artistique
Elle vient du `DESIGN.md` du projet. S'il ne tranche pas, pars sobre et propose-le à l'utilisateur : palette courte avec un seul accent rare, une famille de caractères, lumière dont la source reste hors champ, aucun effet coloré ajouté pour remplir.

## Validations et devis
**Validation 1, à coût nul** : plan de la page, palette, plan du film (plan par plan : image de début, image de fin, mouvement, chapitre, texte) et devis.

**Validation 2** : les images clés, puis le devis du film.

À chaque fois, arrête-toi et demande à l'utilisateur ; si tu es un sous-agent, rends la main à l'agent principal. Le devis vient du manifeste (`media.mjs plan lot.json`). Ordre de grandeur par appel Modal (réservation au timeout ; réel mesuré le 2026-12-31 : `edit` 0,14 à 0,21 $, construction de l'image comprise ; `film` 5 s 2,13 $ et 35 min de rendu) :

| Appel | Estimation |
|---|---|
| `edit`, une image | 0,50 $ |
| `film`, un plan de 1 à 5 s | 3,60 $ |

Un film de 5 plans : 18 $ de vidéo, plus 0,50 $ par image clé, reprises comprises. Total : environ 21 $ (6 images clés à 0,50 $ + 5 plans à 3,60 $, timeouts réservés en entier). Annonce le total, les reprises prévues et le crédit restant. Si le crédit ne suffit pas, propose moins de plans.

## Contrat du film
- **Images clés** : une par raccord. La même image sert de fin au plan n et de début au plan n+1.
- **Raccords en plein mouvement** : la caméra ne s'arrête pas entre deux plans.
- **Plans** : `media.mjs film` donne du 720p à 16 images par seconde, `durée × 16 + 1` images, et `<sortie>.speedmap.json` (avancement visuel cumulé, une valeur par image).
- **Montage** : `initFilm` prend une seule vidéo et une seule carte. Assemble les plans avec `ffmpeg` s'il est installé, sans rien installer sans accord :
  ```text
  ffmpeg -f concat -safe 0 -i plans.txt -an -c:v libx264 -g 4 -pix_fmt yuv420p -movflags +faststart film.mp4
  ```
  Des images clés rapprochées (`-g 4`) rendent le positionnement fluide.
- **Carte du film entier** : pour N plans de même durée, la valeur d'une image du plan k (de 0 à N-1) est `(k + u_k[i]) / N` ; `frames` est la somme des images. Les temps des chapitres suivent : un plan dure `durée + 1/16` seconde.
- **Moteur** : copie `assets/film/scrub-film.js` et `assets/film/film.css` dans le projet, et pars de `assets/film/exemple.html`. `reveal` fait jouer seul le début du premier plan ; si on défile pendant ce temps, il se termine en accéléré, sans saut. Les chapitres s'affichent en légende fixe et un menu les liste.
- **Mobile** : `srcMobile` en portrait, recadré avec `ffmpeg` (même durée, donc même carte), ou des plans dédiés au prix d'un second devis.
- **Affiche et images clés statiques** : en WebP ou AVIF, avec un texte alternatif.
- **Sans film** (mouvement réduit, `Save-Data`, 2G) : aucune requête vidéo.

## Commandes ffmpeg
Affiche (première image du film) :
```text
ffmpeg -i film.mp4 -frames:v 1 -c:v libwebp -quality 80 affiche.webp
```
Image de chapitre, à l'instant `from` du chapitre en secondes (ici 2.5) :
```text
ffmpeg -ss 2.5 -i film.mp4 -frames:v 1 -c:v libwebp -quality 80 chapitre-2.webp
```
Film venu d'ailleurs, sans carte : réencode-le à 16 images par seconde, compte ses images, puis écris une carte linéaire `{fps:16, frames:N, u:i/(N-1)}` (remplace `81` par le nombre compté) :
```text
ffmpeg -i source.mp4 -an -vf fps=16 -c:v libx264 -g 4 -pix_fmt yuv420p -movflags +faststart film.mp4
ffprobe -v error -select_streams v:0 -count_frames -show_entries stream=nb_read_frames -of csv=p=0 film.mp4
node -e "const n=Number(process.argv[1]);require('fs').writeFileSync('film.speedmap.json',JSON.stringify({fps:16,frames:n,u:Array.from({length:n},(_,i)=>i/(n-1))}))" 81
```

## Contrôles
Sers le dossier avec `serve.mjs` (`127.0.0.1` et `::1`, requêtes `Range` pour la vidéo), puis mesure :
```text
node <skill>/scripts/serve.mjs <dossier> --port 4173
node <skill>/scripts/film-check.mjs --url http://127.0.0.1:<port>/ --out .audit/film [--dur 20]
```
Lancé depuis la racine du projet (Playwright du projet). Il mesure bureau 1440×900 et mobile 390×844 à DPR 2 : débordement (`scrollWidth`), console, page sans vidéo, mouvement réduit, défilement capturé sans écran noir de plus de 0,5 s. Il écrit `report.json`, `planche.png`, `bureau-masque.png` et `mobile-masque.png`. Chaque erreur console porte son URL ; une 404 sur `/favicon.ico` va dans `warnings`, sans faire échouer le contrôle.

À faire en plus, à la main : regarder la planche, et comparer la dernière image de chaque plan à la première du suivant.

## Pièges et parades
| Piège | Parade |
|---|---|
| Verrou de défilement | Aucun ; le script lit la position, il ne la retient pas |
| Légende en `sticky` qui décroche | `position: fixed` |
| `will-change` permanent | Seulement pendant le mouvement |
| Serveur local injoignable selon le navigateur | `serve.mjs`, qui écoute sur `127.0.0.1` et `::1` |
| Ancienne vidéo servie après régénération | URL versionnées (`film.mp4?v=2`) |
| Message « envoyé » affiché à tort | Confirmation d'un formulaire seulement après une vraie réponse du serveur |
| Film chargé en entier en mémoire | `<video src>` avec `preload="metadata"` |
| Marque tierce dans la livraison | Ni logo ni produit d'une marque tierce en public |

## Limites des outils ouverts
- Vidéo en 720p. Le 1080p n'est pas garanti.
- La cohérence du sujet d'une vue à l'autre (Qwen-Image-Edit) n'est pas garantie : regarde chaque image clé, et prévois des reprises.
- Le texte et les logos fins se déforment en vidéo : mets le texte en HTML.
- Les seuils de qualité et les coûts restent à calibrer à l'essai.
- Le premier lancement construit l'image Modal et télécharge les poids : Modal le facture en plus de l'estimation.
