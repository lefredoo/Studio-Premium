# wan_app.py : repli vidéo, Wan 2.2 TI2V-5B (Apache-2.0) sur Modal. Lancé par media.mjs :
#   modal run wan_app.py::main --image tete.png --prompt "..." --out out.mp4 --dur 5 --seed 0
# Poids safetensors à une révision figée, aucun code distant. Le timeout borne la dépense : il doit rester égal à ESTIMATES.shot (media-core.mjs).
from pathlib import Path

import modal

REPO = "Wan-AI/Wan2.2-TI2V-5B-Diffusers"
REVISION = "b8fff7315c768468a5333511427288870b2e9635"
MODEL_DIR = "/weights/wan22"
FPS = 24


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

image = modal.Image.debian_slim(python_version="3.11").pip_install(*pins).run_function(download)
app = modal.App("studio-premium-wan22", image=image)


@app.function(gpu="L40S", memory=32768, timeout=900, startup_timeout=600, retries=0, max_containers=1, scaledown_window=2)
def generate(head: bytes, prompt: str, dur: int, seed: int) -> bytes:
    import io

    import torch
    from diffusers import AutoencoderKLWan, WanImageToVideoPipeline
    from diffusers.utils import export_to_video
    from PIL import Image

    vae = AutoencoderKLWan.from_pretrained(MODEL_DIR, subfolder="vae", torch_dtype=torch.float32, use_safetensors=True)
    pipe = WanImageToVideoPipeline.from_pretrained(MODEL_DIR, vae=vae, torch_dtype=torch.bfloat16, use_safetensors=True)
    pipe.to("cuda")

    picture = Image.open(io.BytesIO(head)).convert("RGB")
    ratio = picture.height / picture.width
    height = round((480 * 832 * ratio) ** 0.5 / 32) * 32
    width = round((480 * 832 / ratio) ** 0.5 / 32) * 32
    picture = picture.resize((width, height), Image.LANCZOS)

    frames = pipe(
        image=picture,
        prompt=prompt,
        height=height,
        width=width,
        num_frames=dur * FPS + 1,
        num_inference_steps=30,
        guidance_scale=5.0,
        generator=torch.Generator("cpu").manual_seed(seed),
    ).frames[0]
    export_to_video(frames, "/tmp/out.mp4", fps=FPS)
    return Path("/tmp/out.mp4").read_bytes()


@app.local_entrypoint()
def main(image: str, prompt: str, out: str, dur: int = 5, seed: int = 0):
    Path(out).write_bytes(generate.remote(Path(image).read_bytes(), prompt, dur, seed))
