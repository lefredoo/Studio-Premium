# Studio-Premium

[![skills.sh](https://skills.sh/b/lefredoo/Studio-Premium)](https://skills.sh/lefredoo/Studio-Premium)

Agent skills for Kiro and Claude Code that design, rebuild and audit polished websites: mandatory references, a project `DESIGN.md`, the home page approved before anything else, measured checks, and optional open-model media generation (images, video, 3D) and motion design. Nothing is sent to a generation provider without `--yes`. MIT licensed.

## Contents

| Skill | Role |
|---|---|
| `studio-premium` | Drives the work: brief, inspiration, style, pages, media, checks |
| `ui-stack` | Picks the UI stack and the direction skill |
| `audit-design` | Multi-viewport screenshots and metrics of a local interface, read-only |

### `studio-premium` modes

- **Create**: new showcase site.
- **Rebuild**: an existing site, redesigned.
- **Dashboard**: user or admin area.
- **Audit**: read-only, with a report.
- **3D film**: scroll-driven film (Modal spend requires your agreement).
- **Motion**: video, animated logo, page motion.

## Install

Pick one way. Install all three skills: `studio-premium` relies on the other two. Then ask your agent for a "premium site", a redesign, an audit or a motion design.

### skills.sh

```bash
npx skills add lefredoo/Studio-Premium
```

### Claude Code plugin marketplace

In Claude Code:

```text
/plugin marketplace add lefredoo/Studio-Premium
/plugin install studio-premium@studio-premium-marketplace
```

### Kiro

Import a skill from GitHub with the URL of its folder (Kiro refuses the repository root URL). Do it once per skill:

```text
https://github.com/lefredoo/Studio-Premium/tree/main/skills/studio-premium
https://github.com/lefredoo/Studio-Premium/tree/main/skills/ui-stack
https://github.com/lefredoo/Studio-Premium/tree/main/skills/audit-design
```

### Install script

Works on Windows, Linux and macOS. You need Git and Node.js 22 or newer.

```bash
git clone https://github.com/lefredoo/studio-premium.git
cd studio-premium
node scripts/install.mjs
```

The installer copies the skills into `~/.kiro/skills` and `~/.claude/skills` (`~` is your home folder). A skill that is already there is first moved to `skills-backup/<timestamp>/`, next to the `skills` folder.

| Option | Effect |
|---|---|
| `--target kiro\|claude\|both` | Which tool to install for (default: `both`) |
| `--dest <dir>` | Install into this folder instead (not with `--target`) |
| `--skill <name>` | Only this skill; repeatable |
| `--dry-run` | Show what would be written, write nothing |

## Prerequisites

Only Node.js 22 or newer is required. Everything else is optional and serves some features only.

### Node.js and ffmpeg

`ffmpeg` and `ffprobe` are used to check videos and to edit the film.

| OS | Node.js | ffmpeg |
|---|---|---|
| Windows | `winget install OpenJS.NodeJS.LTS` | `winget install Gyan.FFmpeg` |
| macOS | `brew install node` | `brew install ffmpeg` |
| Linux (Debian, Ubuntu) | [nodejs.org](https://nodejs.org/en/download) or a version manager (distribution packages may be older than 22) | `sudo apt install ffmpeg` |

Open a new terminal after installing, then check with `node -v` and `ffmpeg -version`.

### Playwright (screenshots, audit, film check)

Install it in the project you work on, not globally:

```bash
npm i -D playwright
npx playwright install chromium
```

On Linux, `npx playwright install --with-deps chromium` also installs the system libraries.

### Kaggle and Modal CLIs (video, 3D, image editing)

Install them in a Python virtual environment.

Windows (PowerShell):

```powershell
py -m venv "$HOME\.venvs\studio-premium"
& "$HOME\.venvs\studio-premium\Scripts\Activate.ps1"
pip install kaggle modal
```

macOS and Linux (on Debian or Ubuntu, `sudo apt install python3-venv` first if needed):

```bash
python3 -m venv ~/.venvs/studio-premium
source ~/.venvs/studio-premium/bin/activate
pip install kaggle modal
```

Start your agent tool from the terminal where the environment is active, so that `kaggle` and `modal` are found.

### Accounts and services

| Tool or account | Used for |
|---|---|
| Cloudflare Workers AI, behind an OpenAI-compatible proxy (LiteLLM, for example) exposing `flux-1-schnell` | images |
| Kaggle account and `kaggle` CLI | short video |
| Modal account and `modal` CLI | 3D, image editing, film shots |
| Lazyweb (MCP server) | interface references |

The third-party skills mentioned (`design-taste-frontend`, `impeccable`, `fluid-functionalism`, `scroll-craft`, `improve-animations`, `better-ui`, `unslop`, `web-perf`, `accesslint-audit`) are not included. Install the ones you want to use.

## Environment variables

| Variable | Role |
|---|---|
| `MEDIA_LLM_BASE_URL` | address of the OpenAI-compatible proxy, ends in `/v1` |
| `MEDIA_LLM_KEY` | key of that proxy |
| `MEDIA_LLM_HTTP_HOSTS` | host names allowed over HTTP, comma-separated, without scheme, port, wildcard or space (the loopback already is). Toward a listed http host the key travels in clear text: reserve it for a network you control |
| `KAGGLE_USERNAME`, `KAGGLE_KEY` | Kaggle |
| `MODAL_TOKEN_ID`, `MODAL_TOKEN_SECRET` | Modal |
| `MODAL_MONTHLY_CREDIT_USD` | local monthly cap, 30 by default |
| `LAZYWEB_MCP_TOKEN` | token of the Lazyweb MCP server |

For 3D, create on Modal a secret named `studio-premium-hf` holding `HF_TOKEN`, with DINOv3 access granted on Hugging Face. The Modal apps are prefixed `studio-premium-`.

## Security

- `media.mjs` sends nothing to a provider without `--yes`. `media.mjs plan` first shows the files, texts, destination and estimated cost.
- `media.mjs` refuses a Modal batch that would exceed `MODAL_MONTHLY_CREDIT_USD`. That counter is per machine: also set a spending limit in the Modal dashboard.
- `inspire.mjs` accesses the network to capture public pages (`--dry-run` captures nothing).
- `serve.mjs` only listens on the loopback; `audit-design` refuses remote addresses.
- Keep keys in your environment or a secrets manager, never in the repository.

A skill's instructions guide an agent without constraining it: review the commands it proposes.

## Limits

- Generated video is 480p (hero video) or 720p (film shots); consistency of a subject from one view to another is not guaranteed.
- 3D output has vertex colors, without PBR textures.
- Provider cost estimates and quotas change: check them.
- The network protection of `inspire.mjs` does not cover DNS rebinding.
- Hosting, deployment and back end are out of scope.

## Tests

```bash
npm test
```

No real network call: providers are simulated. CI runs them on Ubuntu, Windows and macOS.

## Licenses

The code of this repository is under the MIT license (`LICENSE`). Dependencies keep theirs (`NOTICE`):

- Remotion: free for up to 3 people, paid beyond that.
- GSAP: free, commercial use included.
- Models: Wan 2.2 (Apache-2.0), TRELLIS.2 (MIT), Qwen-Image-Edit (Apache-2.0), DINOv3 (own license), FLUX.1 [schnell] (Apache-2.0).
- Third-party skills, referenced by name: design-taste-frontend (MIT), impeccable (Apache-2.0), scroll-craft (MIT), fluid-functionalism (MIT), web-perf (Apache-2.0), accesslint-audit (MIT), improve-animations (MIT).
