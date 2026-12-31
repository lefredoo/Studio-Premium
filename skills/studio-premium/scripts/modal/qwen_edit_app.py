# qwen_edit_app.py : image retouchée ou recomposée depuis 1 à 4 références, Qwen-Image-Edit-2511 (Apache-2.0) sur Modal. Lancé par media.mjs :
#   modal run qwen_edit_app.py::main --images '["a.png","b.png"]' --prompt "..." --out out.png --width 1344 --height 768 --seed 0
# Poids safetensors à une révision figée (57,7 Go, d'où l'A100 de 80 Go), aucun code distant.
# Le timeout borne la dépense : timeout, GPU et mémoire doivent rester égaux à ESTIMATES.edit (media-core.mjs).
import json
from pathlib import Path

import modal

REPO = "Qwen/Qwen-Image-Edit-2511"
REVISION = "6f3ccc0b56e431dc6a0c2b2039706d7d26f22cb9"
MODEL_DIR = "/weights/qwen-edit"


def download():
    from huggingface_hub import snapshot_download

    snapshot_download(REPO, revision=REVISION, local_dir=MODEL_DIR, allow_patterns=["*.json", "*.safetensors", "tokenizer/*", "processor/*"])


# Les versions sont celles de requirements.lock.txt.
PINNED = (
    "torch", "torchvision", "diffusers", "transformers", "huggingface_hub", "accelerate", "safetensors",
    "sentencepiece", "pillow", "numpy",
)
LOCK = Path(__file__).with_name("requirements.lock.txt")
# Dans le conteneur le fichier n'est pas présent : l'image est déjà construite.
pins = [l.strip() for l in LOCK.read_text().splitlines() if l.split("==")[0] in PINNED] if LOCK.exists() else []

image = modal.Image.debian_slim(python_version="3.11").pip_install(*pins).run_function(download, timeout=3600)
app = modal.App("studio-premium-qwen-edit", image=image)


@app.function(gpu="A100-80GB", memory=65536, timeout=450, startup_timeout=600, retries=0, max_containers=1, scaledown_window=2)
def generate(pictures: list, prompt: str, width: int, height: int, seed: int) -> bytes:
    import io
    import resource
    import time

    import torch
    from diffusers import QwenImageEditPlusPipeline
    from PIL import Image

    t0 = time.monotonic()
    pipe = QwenImageEditPlusPipeline.from_pretrained(MODEL_DIR, torch_dtype=torch.bfloat16, use_safetensors=True)
    pipe.to("cuda")
    t1 = time.monotonic()
    result = pipe(
        image=[Image.open(io.BytesIO(p)).convert("RGB") for p in pictures],
        prompt=prompt,
        negative_prompt=" ",
        true_cfg_scale=4.0,
        width=width,
        height=height,
        num_inference_steps=30,
        generator=torch.Generator("cpu").manual_seed(seed),
    ).images[0]
    out = io.BytesIO()
    result.save(out, format="PNG")
    print(f"mesures : chargement {t1 - t0:.0f} s, calcul {time.monotonic() - t1:.0f} s, VRAM {torch.cuda.max_memory_allocated() / 2**30:.2f} Gio alloués, "
          f"{torch.cuda.max_memory_reserved() / 2**30:.2f} réservés, RAM {resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 2**20:.2f} Gio", flush=True)
    return out.getvalue()


@app.local_entrypoint()
def main(images: str, prompt: str, out: str, width: int = 1024, height: int = 1024, seed: int = 0):
    pictures = [Path(p).read_bytes() for p in json.loads(images)]
    Path(out).write_bytes(generate.remote(pictures, prompt, width, height, seed))
