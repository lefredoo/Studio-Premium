# 3D film (optional mode)

A film driven by scrolling. Offer it only when the subject justifies it (a brand that wants a strong effect, an object to show from several angles) and the user accepts a spend on their Modal credit. Otherwise, stay in Create or Rebuild mode.

## Delivery conditions

| Condition | How to meet it | How to check it |
|---|---|---|
| Free scrolling | The engine reads the position and neither holds nor moves it. A dense passage (a price table, for example) gets more page height. | Wheel, keyboard and touch respond at all times, in both directions. |
| Page usable without the video | Headings, explanations, still images and links are written in the HTML; the film is added on top. | Turn the video off: a visitor understands the offer and can still get in touch. |
| Video spend accepted through a priced agreement | The request for agreement carries the amount, for example "run the shots for $18?". A "yes" to the film plan covers no charge. | The accepted amount appears in the conversation before the first video call. |

## Brand path
The film starts from the logo the user provides, never a third party's. Ask `media.mjs edit`, with the logo passed as `--ref`, for a volume version placed in a setting that serves the brand. Compare letters and proportions with the original before going further. Count one shot per message to get across, five at most.

## Product path
You need real photos of the product from several angles: an object that exists is not invented. A possible sequence: bring the object in on a neutral background, orbit it, then link to in-situation photos.

`media.mjs mesh` (TRELLIS.2) only suits a shape without exact dimensions, never a product whose geometry matters.

## Art direction
It comes from the project's `DESIGN.md`. If that does not settle it, start restrained and propose it to the user: a short palette with a single rare accent, one type family, light whose source stays out of frame, no color effect added as filler.

## Approvals and quote
**Approval 1, at zero cost**: page plan, palette, film plan (shot by shot: start image, end image, motion, chapter, text) and quote.

**Approval 2**: the keyframes, then the film quote.

Each time, stop and ask the user; if you are a sub-agent, hand back to the main agent. The quote comes from the manifest (`media.mjs plan batch.json`). Order of magnitude per Modal call (reservation at the timeout; actual measured on 2026-12-31: `edit` $0.14 to $0.21, image build included; `film` 5 s $2.13 and 35 min of rendering):

| Call | Estimate |
|---|---|
| `edit`, one image | $0.50 |
| `film`, one shot of 1 to 5 s | $3.60 |

A 5-shot film: $18 of video, plus $0.50 per keyframe, retakes included. Total: about $21 (6 keyframes at $0.50 + 5 shots at $3.60, timeouts reserved in full). Announce the total, the planned retakes and the remaining credit. If the credit is not enough, propose fewer shots.

## Film contract
- **Keyframes**: one per transition. The same image is the end of shot n and the start of shot n+1.
- **Cuts in full motion**: the camera does not stop between two shots.
- **Shots**: `media.mjs film` produces 720p at 16 frames per second, `duration × 16 + 1` frames, and `<output>.speedmap.json` (cumulative visual progress, one value per frame).
- **Editing**: `initFilm` takes a single video and a single map. Join the shots with `ffmpeg` if it is installed, installing nothing without agreement:
  ```text
  ffmpeg -f concat -safe 0 -i shots.txt -an -c:v libx264 -g 4 -pix_fmt yuv420p -movflags +faststart film.mp4
  ```
  Close keyframes (`-g 4`) make seeking smooth.
- **Map of the whole film**: for N shots of the same duration, the value of a frame of shot k (0 to N-1) is `(k + u_k[i]) / N`; `frames` is the sum of the frames. Chapter times follow: one shot lasts `duration + 1/16` second.
- **Engine**: copy `assets/film/scrub-film.js` and `assets/film/film.css` into the project, and start from `assets/film/exemple.html`. `reveal` plays the beginning of the first shot on its own; if someone scrolls meanwhile, it finishes faster, without a jump. Chapters show as a fixed caption and a menu lists them.
- **Mobile**: `srcMobile` in portrait, cropped with `ffmpeg` (same duration, so same map), or dedicated shots at the cost of a second quote.
- **Poster and static keyframes**: in WebP or AVIF, with alternative text.
- **Without the film** (reduced motion, `Save-Data`, 2G): no video request.

## ffmpeg commands
Poster (first frame of the film):
```text
ffmpeg -i film.mp4 -frames:v 1 -c:v libwebp -quality 80 poster.webp
```
Chapter image, at the chapter's `from` time in seconds (here 2.5):
```text
ffmpeg -ss 2.5 -i film.mp4 -frames:v 1 -c:v libwebp -quality 80 chapter-2.webp
```
A film from elsewhere, without a map: re-encode it at 16 frames per second, count its frames, then write a linear map `{fps:16, frames:N, u:i/(N-1)}` (replace `81` with the counted number):
```text
ffmpeg -i source.mp4 -an -vf fps=16 -c:v libx264 -g 4 -pix_fmt yuv420p -movflags +faststart film.mp4
ffprobe -v error -select_streams v:0 -count_frames -show_entries stream=nb_read_frames -of csv=p=0 film.mp4
node -e "const n=Number(process.argv[1]);require('fs').writeFileSync('film.speedmap.json',JSON.stringify({fps:16,frames:n,u:Array.from({length:n},(_,i)=>i/(n-1))}))" 81
```

## Checks
Serve the folder with `serve.mjs` (`127.0.0.1` and `::1`, `Range` requests for video), then measure:
```text
node <skill>/scripts/serve.mjs <folder> --port 4173
node <skill>/scripts/film-check.mjs --url http://127.0.0.1:<port>/ --out .audit/film [--dur 20]
```
Run from the project root (the project's Playwright). It measures desktop 1440×900 and mobile 390×844 at DPR 2: overflow (`scrollWidth`), console, page without video, reduced motion, scrolling captured with no black screen longer than 0.5 s. It writes `report.json`, `sheet.png`, `desktop-masked.png` and `mobile-masked.png`. Each console error carries its URL; a 404 on `/favicon.ico` goes into `warnings` without failing the check.

Also do by hand: look at the contact sheet, and compare the last frame of each shot with the first of the next.

## Pitfalls and countermeasures
| Pitfall | Countermeasure |
|---|---|
| Scroll lock | None; the script reads the position, it does not hold it |
| A `sticky` caption that comes loose | `position: fixed` |
| Permanent `will-change` | Only during motion |
| Local server unreachable depending on the browser | `serve.mjs`, which listens on `127.0.0.1` and `::1` |
| Old video served after regeneration | Versioned URLs (`film.mp4?v=2`) |
| "Sent" message shown wrongly | Confirm a form only after a real server response |
| Whole film loaded into memory | `<video src>` with `preload="metadata"` |
| Third-party brand in the deliverable | No third-party logo or product in public |

## Limits of the open tools
- Video in 720p. 1080p is not guaranteed.
- Subject consistency from one view to another (Qwen-Image-Edit) is not guaranteed: look at every keyframe and plan retakes.
- Fine text and logos distort in video: put text in HTML.
- Quality thresholds and costs still need calibrating by trial.
- The first run builds the Modal image and downloads the weights: Modal bills that on top of the estimate.
