# wan_flf2v_app.py : plan de film entre une image de début et une image de fin, Wan 2.2 I2V A14B (Apache-2.0) sur Modal. Lancé par media.mjs :
#   modal run wan_flf2v_app.py::main --start a.png --end b.png --prompt "..." --out out.mp4 --speedmap out.speedmap.json --dur 5 --seed 0
# Le mode début et fin passe par l'argument last_image de WanImageToVideoPipeline (diffusers) : Wan 2.2 n'a pas de dépôt FLF2V séparé.
# Poids safetensors à une révision figée (126 Go sur disque), aucun code distant.
# Le timeout borne la dépense : timeout, GPU et mémoire doivent rester égaux à ESTIMATES.film (media-core.mjs).
import json
from pathlib import Path

import modal

REPO = "Wan-AI/Wan2.2-I2V-A14B-Diffusers"
REVISION = "596658fd9ca6b7b71d5057529bbf319ecbc61d74"
MODEL_DIR = "/weights/wan22-a14b"
FPS = 16


def download():
    from huggingface_hub import snapshot_download

    snapshot_download(REPO, revision=REVISION, local_dir=MODEL_DIR, allow_patterns=["*.json", "*.safetensors", "tokenizer/*"])


# Les versions sont celles de requirements.lock.txt (parties communes à la vidéo).
PINNED = (
    "torch", "torchvision", "diffusers", "transformers", "huggingface_hub", "accelerate", "safetensors",
    "ftfy", "sentencepiece", "imageio", "imageio-ffmpeg", "pillow", "numpy",
)
LOCK = Path(__file__).with_name("requirements.lock.txt")
# Dans le conteneur le fichier n'est pas présent : l'image est déjà construite.
pins = [l.strip() for l in LOCK.read_text().splitlines() if l.split("==")[0] in PINNED] if LOCK.exists() else []

image = modal.Image.debian_slim(python_version="3.11").pip_install(*pins).run_function(download, timeout=3600)
app = modal.App("studio-premium-wan22-flf2v", image=image)


def speed_map(frames):
    """Avancement visuel cumulé (0 à 1), une valeur par image : le défilement suit le mouvement réel."""
    import numpy as np

    steps = np.abs(np.diff(np.asarray(frames, dtype=np.float32), axis=0)).mean(axis=(1, 2, 3)).astype(np.float64)
    mean = steps.mean()
    # Plancher : une image immobile avance quand même un peu, pour que la carte reste inversible.
    steps = steps + mean * 0.05 if mean > 0 else np.ones_like(steps)
    total = np.concatenate([[0.0], np.cumsum(steps)])
    u = [round(float(v), 6) for v in total / total[-1]]
    u[0], u[-1] = 0.0, 1.0
    return {"fps": FPS, "frames": len(u), "u": u}


@app.function(gpu="A100-80GB", memory=98304, timeout=3000, startup_timeout=600, retries=0, max_containers=1, scaledown_window=2)
def generate(start: bytes, end: bytes, prompt: str, dur: int, seed: int):
    import io
    import resource
    import time

    import torch
    from diffusers import AutoencoderKLWan, WanImageToVideoPipeline
    from diffusers.utils import export_to_video
    from PIL import Image, ImageOps

    t0 = time.monotonic()
    vae = AutoencoderKLWan.from_pretrained(MODEL_DIR, subfolder="vae", torch_dtype=torch.float32, use_safetensors=True)
    pipe = WanImageToVideoPipeline.from_pretrained(MODEL_DIR, vae=vae, torch_dtype=torch.bfloat16, use_safetensors=True)
    pipe.enable_model_cpu_offload()
    t1 = time.monotonic()

    first = Image.open(io.BytesIO(start)).convert("RGB")
    ratio = first.height / first.width
    height = round((1280 * 720 * ratio) ** 0.5 / 16) * 16
    width = round((1280 * 720 / ratio) ** 0.5 / 16) * 16
    first = ImageOps.fit(first, (width, height), Image.LANCZOS)
    last = ImageOps.fit(Image.open(io.BytesIO(end)).convert("RGB"), (width, height), Image.LANCZOS)

    frames = pipe(
        image=first,
        last_image=last,
        prompt=prompt,
        height=height,
        width=width,
        num_frames=dur * FPS + 1,
        num_inference_steps=30,
        guidance_scale=3.5,
        generator=torch.Generator("cpu").manual_seed(seed),
    ).frames[0]
    export_to_video(frames, "/tmp/out.mp4", fps=FPS)
    print(f"mesures : chargement {t1 - t0:.0f} s, calcul {time.monotonic() - t1:.0f} s, VRAM {torch.cuda.max_memory_allocated() / 2**30:.2f} Gio alloués, "
          f"{torch.cuda.max_memory_reserved() / 2**30:.2f} réservés, RAM {resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 2**20:.2f} Gio", flush=True)
    return Path("/tmp/out.mp4").read_bytes(), speed_map(frames)


@app.local_entrypoint()
def main(start: str, end: str, prompt: str, out: str, speedmap: str, dur: int = 5, seed: int = 0):
    video, curve = generate.remote(Path(start).read_bytes(), Path(end).read_bytes(), prompt, dur, seed)
    Path(out).write_bytes(video)
    Path(speedmap).write_text(json.dumps(curve), encoding="utf-8")
