# Media (`media.mjs`)

A "photos only" mode is still possible: ask about it in the brief.

## Allowed models (closed list in the script)

| Visual | Model | License | Provider | Cost |
|---|---|---|---|---|
| Image | `flux-1-schnell` (default) | Apache-2.0 | LiteLLM proxy, Cloudflare Workers AI | $0 (free daily quota) |
| Image | `z-image-turbo` | Apache-2.0 | LiteLLM proxy, if the route exists there | — |
| Hero video | `wan2.2-ti2v-5b`, 480p, 1 to 5 s | Apache-2.0 | Kaggle (default); Modal with `--provider modal` | Kaggle $0; Modal about $0.70 |
| 3D object | `trellis.2-4b` | MIT | Modal | about $0.51 |
| Image from 1 to 4 references (`edit`) | `qwen-image-edit-2511` | Apache-2.0 | Modal | about $0.50 per image |
| Film shot between two images (`film`), 720p, 1 to 5 s | `wan2.2-flf2v-14b` (Wan 2.2 I2V A14B) | Apache-2.0 | Modal | about $3.60 per shot |

Modal amounts are reservations at the timeout (`mesh` 600 s, `edit` 450 s, `film` 3000 s); the measured actual is lower (measurements in `references/film-3d.md`). Full mode: `references/film-3d.md`.

`--seed` is ignored for `flux-1-schnell`: Cloudflare refuses it.

Video on Kaggle, measured (T4, 5 s at 832×480): about 25 min of compute and, queue included, 20 to 60 min in total. The script waits up to 2 h. Announce this delay before starting.

Refused: FLUX.1 [dev], FLUX.2 [dev] (non-commercial), HunyuanVideo, Hunyuan3D (license that excludes the EU, the United Kingdom and South Korea).

## 3D: what to know before offering it
- **Cut-out image required**: PNG with an alpha channel and a truly transparent background. An opaque image is refused before anything is sent.
- **Output**: GLB with vertex colors, **without PBR textures**. RMBG-2.0 (background removal) and nvdiffrast (texture baking) are excluded, their licenses being non-commercial.
- **DINOv3**, used by TRELLIS.2, is under its own license, with access to request on Hugging Face. The user then creates the Modal secret `studio-premium-hf` (`HF_TOKEN`).

## Costs and caps
- Modal: `media.mjs` refuses any batch that would exceed the remaining free credit (`MODAL_MONTHLY_CREDIT_USD`, $30 by default). Ledger: `~/.cache/studio-premium/modal-ledger.json`.
- This cap is **local, per machine**: two machines each count on their own. Advise the user to **set a spending limit in the Modal dashboard**.
- Quota exhausted: the script stops and says so. It never switches to another provider on its own.

## Consent
1. `node <skill>/scripts/media.mjs plan batch.json`: manifest (files and texts sent, destination, model, estimated cost); nothing is generated.
2. Show the manifest, then stop and ask the user; if you are a sub-agent, hand back to the main agent.
3. Only after agreement: the same request with `--yes`.

No client photo, confidential photo or photo of an identifiable person is sent without this agreement. With Kaggle, the head image and the kernel stay on the Kaggle account; the private dataset is deleted after retrieval if the CLI allows it, otherwise the script asks you to do it by hand. After a failure (quota, error, timeout), the script prints on stderr the name of the `<slug>-in` dataset to delete by hand.

## Commands
```text
node <skill>/scripts/media.mjs still "<prompt>" public/hero.png --ar 16:9 [--seed N] --yes
node <skill>/scripts/media.mjs shot "<prompt>" hero.png public/hero.mp4 [--dur 5] [--provider kaggle|modal] --yes
node <skill>/scripts/media.mjs mesh cutout-object.png public/object.glb --yes
node <skill>/scripts/media.mjs edit "<prompt>" public/key-1.png --ref a.png [--ref b.png] [--ar 16:9] --yes
node <skill>/scripts/media.mjs film "<prompt>" key-1.png key-2.png public/shot-1.mp4 [--dur 5] --yes
node <skill>/scripts/media.mjs run batch.json --yes
```
`batch.json`: `{ "items": [{ "kind": "still"|"shot"|"mesh"|"edit"|"film", "prompt": "…", "out": "…", "ref": "…", "refs": ["…"], "end": "…", "ar": "16:9", "seed": 1 }] }`. `edit` takes `refs`; `film` takes `ref` (start) and `end`, and also writes `<output>.speedmap.json`.

## Configuration
Values are never displayed or written.
- Images: `MEDIA_LLM_BASE_URL` (OpenAI-compatible proxy, for example LiteLLM, ending in `/v1`) and `MEDIA_LLM_KEY` (the proxy's key, not the provider's).
- `MEDIA_LLM_HTTP_HOSTS` (optional): comma-separated host names reachable over plain HTTP in addition to the loopback (a Docker network, for example). Everywhere else, HTTPS is mandatory.
- Kaggle: `kaggle` CLI, `KAGGLE_USERNAME` and `KAGGLE_KEY`.
- Modal: `modal` CLI, `MODAL_TOKEN_ID` and `MODAL_TOKEN_SECRET`; `MODAL_MONTHLY_CREDIT_USD` for the local cap.
- Provide these variables through the process environment (the secrets manager of your choice). Write them neither in the repository nor on the command line.

## After generation
- Every successful visual is logged in `docs/design/medias.md` (date, model, license, prompt, file).
- Look at the result before integrating it. Optimize (AVIF or WebP, poster image, mobile video source).
- Exit codes: 0 success, 1 failure or partial batch, 2 usage, 3 agreement or configuration missing.
- Fallback if everything fails: an animated hero in GSAP from images, 3D in Three.js.
