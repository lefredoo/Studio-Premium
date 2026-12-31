# studio-premium

Des skills pour agents de code (Kiro, Claude Code) qui conçoivent, refont et auditent des sites soignés, avec inspiration obligatoire, `DESIGN.md`, accueil validé avant le reste et contrôles mesurés.

**English summary.** Agent skills for Kiro and Claude Code to design, rebuild and audit polished websites: mandatory references, a project `DESIGN.md`, the home page approved before anything else, measured checks, and optional open-model media generation (images, video, 3D) and motion design. Nothing is sent to a generation provider without `--yes`. The skills and their messages are written in French. MIT licensed.

## Contenu

| Skill | Rôle |
|---|---|
| `studio-premium` | Pilote le travail : brief, inspiration, style, pages, médias, contrôles |
| `ui-stack` | Choisit la pile UI et le skill de direction |
| `audit-design` | Captures multi-écrans et métriques d'une interface locale, en lecture seule |

### Modes de `studio-premium`

- **Créer** : nouveau site vitrine.
- **Refaire** : site existant repensé.
- **Dashboard** : espace utilisateur ou admin.
- **Audit** : lecture seule et rapport.
- **Film 3D** : film piloté par le défilement (dépense Modal soumise à accord).
- **Motion** : vidéo, logo animé, mouvement des pages.

## Installation

Clone le dépôt, puis copie les trois dossiers de `skills/` dans le dossier des skills de ton outil. La copie remplace les fichiers du même nom.

Kiro (`~/.kiro/skills`) :

```bash
mkdir -p ~/.kiro/skills && cp -R skills/* ~/.kiro/skills/
```

Claude Code (`~/.claude/skills`) :

```bash
mkdir -p ~/.claude/skills && cp -R skills/* ~/.claude/skills/
```

Sous PowerShell, remplace `.kiro` par `.claude` selon l'outil :

```powershell
New-Item -ItemType Directory -Force "$HOME\.kiro\skills" | Out-Null
Copy-Item -Recurse -Force skills\* "$HOME\.kiro\skills\"
```

Demande ensuite un « site premium », une refonte, un audit ou un motion design.

## Prérequis

Node.js 22 ou plus. Tout le reste est facultatif et ne sert qu'à certaines fonctions.

| Outil ou compte | Sert à |
|---|---|
| Playwright (installé dans ton projet) | captures d'inspiration, audit, contrôle du film |
| ffmpeg et ffprobe | contrôle des vidéos, montage du film |
| Cloudflare Workers AI, derrière un proxy compatible OpenAI (LiteLLM, par exemple) exposant `flux-1-schnell` | images |
| Compte Kaggle et CLI `kaggle` | vidéo courte |
| Compte Modal et CLI `modal` | 3D, retouche d'images, plans de film |
| Lazyweb (serveur MCP) | références d'interface |

Les skills tiers cités (`design-taste-frontend`, `impeccable`, `fluid-functionalism`, `scroll-craft`, `improve-animations`, `better-ui`, `unslop`, `web-perf`, `accesslint-audit`) ne sont pas inclus. Installe ceux que tu veux utiliser.

## Variables d'environnement

| Variable | Rôle |
|---|---|
| `MEDIA_LLM_BASE_URL` | adresse du proxy compatible OpenAI, finit par `/v1` |
| `MEDIA_LLM_KEY` | clé de ce proxy |
| `MEDIA_LLM_HTTP_HOSTS` | noms d'hôte admis en HTTP, séparés par des virgules, sans schéma, port, joker ni espace (la boucle locale l'est déjà). Vers un hôte http listé, la clé part en clair : réserve-le à un réseau que tu contrôles |
| `KAGGLE_USERNAME`, `KAGGLE_KEY` | Kaggle |
| `MODAL_TOKEN_ID`, `MODAL_TOKEN_SECRET` | Modal |
| `MODAL_MONTHLY_CREDIT_USD` | plafond mensuel local, 30 par défaut |
| `LAZYWEB_MCP_TOKEN` | jeton du serveur MCP Lazyweb |

Pour la 3D, crée sur Modal un secret nommé `studio-premium-hf` contenant `HF_TOKEN`, avec un accès à DINOv3 accordé sur Hugging Face. Les applications Modal sont préfixées `studio-premium-`.

## Sécurité

- `media.mjs` n'envoie rien à un fournisseur sans `--yes`. `media.mjs plan` affiche d'abord les fichiers, les textes, la destination et le coût estimé.
- `media.mjs` refuse un lot Modal qui dépasserait `MODAL_MONTHLY_CREDIT_USD`. Ce compteur est propre à la machine : fixe aussi une limite de dépense dans le tableau de bord Modal.
- `inspire.mjs` accède au réseau pour capturer des pages publiques (`--dry-run` ne capture rien).
- `serve.mjs` n'écoute que sur la boucle locale ; `audit-design` refuse les adresses distantes.
- Garde les clés dans ton environnement ou un gestionnaire de secrets, jamais dans le dépôt.

Les consignes d'un skill orientent un agent sans le contraindre : relis les commandes qu'il te propose.

## Limites

- Skills, messages et documentation sont en français.
- Vidéo générée en 480p (vidéo de hero) ou 720p (plans de film) ; la cohérence d'un sujet d'une vue à l'autre n'est pas garantie.
- La 3D sort en couleurs par sommet, sans textures PBR.
- Les estimations de coût et les quotas des fournisseurs changent : vérifie-les.
- La protection réseau de `inspire.mjs` ne couvre pas le DNS rebinding.
- Hébergement, déploiement et back-end sont hors périmètre.

## Tests

```bash
npm test
```

Aucun appel réseau réel : les fournisseurs sont simulés.

## Licences

Le code de ce dépôt est sous licence MIT (`LICENSE`). Les dépendances gardent la leur (`NOTICE`) :

- Remotion : gratuit jusqu'à 3 personnes, payant au-delà.
- GSAP : gratuit, usage commercial inclus.
- Modèles : Wan 2.2 (Apache-2.0), TRELLIS.2 (MIT), Qwen-Image-Edit (Apache-2.0), DINOv3 (licence propre), FLUX.1 [schnell] (Apache-2.0).
- Skills tiers, appelés par leur nom : design-taste-frontend (MIT), impeccable (Apache-2.0), scroll-craft (MIT), fluid-functionalism (MIT), web-perf (Apache-2.0), accesslint-audit (MIT), improve-animations (MIT).
