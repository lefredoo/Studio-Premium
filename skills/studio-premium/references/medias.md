# Médias (`media.mjs`)

Un mode « photos seulement » reste possible : demande-le dans le brief.

## Modèles autorisés (liste fermée dans le script)

| Visuel | Modèle | Licence | Fournisseur | Coût |
|---|---|---|---|---|
| Image | `flux-1-schnell` (défaut) | Apache-2.0 | proxy LiteLLM, Cloudflare Workers AI | 0 $ (quota gratuit quotidien) |
| Image | `z-image-turbo` | Apache-2.0 | proxy LiteLLM, si la route y existe | — |
| Vidéo de hero | `wan2.2-ti2v-5b`, 480p, 1 à 5 s | Apache-2.0 | Kaggle (défaut) ; Modal avec `--provider modal` | Kaggle 0 $ ; Modal environ 0,70 $ |
| Objet 3D | `trellis.2-4b` | MIT | Modal | environ 0,51 $ |
| Image depuis 1 à 4 références (`edit`) | `qwen-image-edit-2511` | Apache-2.0 | Modal | environ 0,50 $ par image |
| Plan de film entre deux images (`film`), 720p, 1 à 5 s | `wan2.2-flf2v-14b` (Wan 2.2 I2V A14B) | Apache-2.0 | Modal | environ 3,60 $ par plan |

Les montants Modal sont des réservations au timeout (`mesh` 600 s, `edit` 450 s, `film` 3000 s) ; le réel mesuré est plus bas (mesures dans `references/film-3d.md`). Mode complet : `references/film-3d.md`.

`--seed` est ignoré pour `flux-1-schnell` : Cloudflare le refuse.

Vidéo sur Kaggle, mesurée (T4, 5 s en 832×480) : environ 25 min de calcul et, file d'attente comprise, 20 à 60 min au total. Le script attend jusqu'à 2 h. Annonce ce délai avant de lancer.

Refusés : FLUX.1 [dev], FLUX.2 [dev] (non commercial), HunyuanVideo, Hunyuan3D (licence qui exclut l'UE, le Royaume-Uni et la Corée du Sud).

## 3D : ce qu'il faut savoir avant de la proposer
- **Image détourée requise** : PNG avec canal alpha et fond réellement transparent. Une image opaque est refusée avant tout envoi.
- **Sortie** : GLB en couleurs par sommet, **sans textures PBR**. RMBG-2.0 (détourage) et nvdiffrast (cuisson des textures) sont exclus, leurs licences étant non commerciales.
- **DINOv3**, utilisé par TRELLIS.2, est sous sa propre licence, avec un accès à demander sur Hugging Face. L'utilisateur crée ensuite sur Modal le secret `studio-premium-hf` (`HF_TOKEN`).

## Coûts et plafonds
- Modal : `media.mjs` refuse tout lot qui dépasserait le crédit gratuit restant (`MODAL_MONTHLY_CREDIT_USD`, 30 $ par défaut). Journal : `~/.cache/studio-premium/modal-ledger.json`.
- Ce plafond est **local, propre à une machine** : deux machines comptent chacune de leur côté. Recommande à l'utilisateur de **fixer une limite de dépense dans le tableau de bord Modal**.
- Quota épuisé : le script s'arrête et le dit. Il ne bascule jamais tout seul vers un autre fournisseur.

## Consentement
1. `node <skill>/scripts/media.mjs plan lot.json` : manifeste (fichiers et textes envoyés, destination, modèle, coût estimé), rien n'est généré.
2. Montre le manifeste, puis arrête-toi et demande à l'utilisateur ; si tu es un sous-agent, rends la main à l'agent principal.
3. Après accord seulement : la même demande avec `--yes`.

Aucune photo client, confidentielle ou de personne identifiable ne part sans cet accord. Avec Kaggle, l'image de tête et le noyau restent sur le compte Kaggle ; le jeu de données privé est supprimé après récupération si la CLI le permet, sinon le script demande de le faire à la main. Après un échec (quota, erreur, délai), le script affiche sur stderr le nom du jeu de données `<slug>-in` à supprimer à la main.

## Commandes
```text
node <skill>/scripts/media.mjs still "<prompt>" public/hero.png --ar 16:9 [--seed N] --yes
node <skill>/scripts/media.mjs shot "<prompt>" hero.png public/hero.mp4 [--dur 5] [--provider kaggle|modal] --yes
node <skill>/scripts/media.mjs mesh objet-detoure.png public/objet.glb --yes
node <skill>/scripts/media.mjs edit "<prompt>" public/cle-1.png --ref a.png [--ref b.png] [--ar 16:9] --yes
node <skill>/scripts/media.mjs film "<prompt>" cle-1.png cle-2.png public/plan-1.mp4 [--dur 5] --yes
node <skill>/scripts/media.mjs run lot.json --yes
```
`lot.json` : `{ "items": [{ "kind": "still"|"shot"|"mesh"|"edit"|"film", "prompt": "…", "out": "…", "ref": "…", "refs": ["…"], "end": "…", "ar": "16:9", "seed": 1 }] }`. `edit` prend `refs` ; `film` prend `ref` (début) et `end` (fin), et écrit aussi `<sortie>.speedmap.json`.

## Configuration
Les valeurs ne s'affichent ni ne s'écrivent jamais.
- Images : `MEDIA_LLM_BASE_URL` (proxy compatible OpenAI, par exemple LiteLLM, finit par `/v1`) et `MEDIA_LLM_KEY` (clé du proxy, pas celle du fournisseur).
- `MEDIA_LLM_HTTP_HOSTS` (facultative) : noms d'hôtes, séparés par des virgules, joignables en HTTP simple en plus de la boucle locale (réseau Docker, par exemple). Partout ailleurs, HTTPS est obligatoire.
- Kaggle : CLI `kaggle`, `KAGGLE_USERNAME` et `KAGGLE_KEY`.
- Modal : CLI `modal`, `MODAL_TOKEN_ID` et `MODAL_TOKEN_SECRET` ; `MODAL_MONTHLY_CREDIT_USD` pour le plafond local.
- Fournis ces variables par l'environnement du processus (gestionnaire de secrets de ton choix). Ne les écris ni dans le dépôt ni dans la ligne de commande.

## Après génération
- Chaque visuel réussi est consigné dans `docs/design/medias.md` (date, modèle, licence, prompt, fichier).
- Regarde le résultat avant de l'intégrer. Optimise (AVIF ou WebP, image d'affiche, source vidéo mobile).
- Codes de sortie : 0 succès, 1 échec ou lot partiel, 2 usage, 3 accord ou configuration manquant.
- Repli si tout échoue : hero animé en GSAP à partir d'images, 3D en Three.js.
