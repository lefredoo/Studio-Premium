# run.py : vidéo image-vers-vidéo Wan 2.2 TI2V-5B (Apache-2.0) sur un T4 Kaggle. Gabarit : media.mjs remplace les deux marqueurs base64.
# Dépôt au format diffusers : le dépôt d'origine contient des poids .pth, ici seuls des safetensors sont chargés. Aucun code distant n'est exécuté.
import base64
import gc
import glob
import json
import os
import resource
import subprocess
import sys
import time

START = time.time()
os.environ["PYTORCH_CUDA_ALLOC_CONF"] = "expandable_segments:True"
PARAMS = json.loads(base64.b64decode("__PARAMS_B64__"))
REQUIREMENTS = base64.b64decode("__REQUIREMENTS_B64__").decode().split()
subprocess.check_call([sys.executable, "-m", "pip", "install", "--quiet", *REQUIREMENTS])

import torch
from diffusers import AutoencoderKLWan, WanImageToVideoPipeline
from diffusers.utils import export_to_video
from huggingface_hub import snapshot_download
from PIL import Image

REPO = "Wan-AI/Wan2.2-TI2V-5B-Diffusers"
REVISION = "b8fff7315c768468a5333511427288870b2e9635"
FPS = 24

local = snapshot_download(REPO, revision=REVISION, allow_patterns=["*.json", "*.safetensors", "tokenizer/*"])
vae = AutoencoderKLWan.from_pretrained(local, subfolder="vae", torch_dtype=torch.float32, use_safetensors=True)
pipe = WanImageToVideoPipeline.from_pretrained(local, vae=vae, torch_dtype=torch.float16, use_safetensors=True)
pipe.enable_model_cpu_offload()
# Pas de VAE en tuiles : avec diffusers 0.35.1, tiled_encode saute le découpage 2x2 du VAE 2.2 (erreur « 12 channels », essai réel).

image = Image.open(glob.glob("/kaggle/input/**/input.png", recursive=True)[0]).convert("RGB")
# 480p : surface d'environ 832x480, au ratio de l'image de départ, dimensions multiples de 32.
ratio = image.height / image.width
height = round((480 * 832 * ratio) ** 0.5 / 32) * 32
width = round((480 * 832 / ratio) ** 0.5 / 32) * 32
image = image.resize((width, height), Image.LANCZOS)

# Le prompt est encodé d'abord, puis l'encodeur de texte (environ 11 Gio) quitte le GPU : la chaîne d'offload de diffusers
# le laisserait en place pendant que le VAE encode l'image (mémoire insuffisante sur T4, essai réel).
with torch.no_grad():  # sans lui, l'encodage hors pipeline garde le graphe et sature le T4
    prompt_embeds, negative_prompt_embeds = pipe.encode_prompt(prompt=PARAMS["prompt"], negative_prompt="", device=torch.device("cuda"))
# L'encodeur de texte (11 Gio) ne sert plus. Il est retiré avant de reposer les crochets d'offload, sinon ceux-ci le gardent en RAM
# et le noyau est tué faute de mémoire au décodage (essai réel).
pipe.text_encoder = None
pipe.maybe_free_model_hooks()
gc.collect()
torch.cuda.empty_cache()
print("SPM_RAM " + " ".join(l for l in open("/proc/meminfo").read().splitlines() if l.startswith(("MemTotal", "MemAvailable"))), flush=True)

# La chaîne d'offload ne sort pas le VAE (environ 3 Gio en float32) après l'encodage de l'image : sans ce crochet, le débruitage
# sature le T4 (essai réel). Le décodage le ramène sur le GPU.
def free_vae(module, args):
    if pipe.vae.device.type == "cuda":
        pipe.vae.to("cpu")
        torch.cuda.empty_cache()


pipe.transformer.register_forward_pre_hook(free_vae)

frames = pipe(
    image=image,
    prompt_embeds=prompt_embeds,
    negative_prompt_embeds=negative_prompt_embeds,
    height=height,
    width=width,
    num_frames=PARAMS["dur"] * FPS + 1,
    num_inference_steps=30,
    guidance_scale=5.0,
    generator=torch.Generator("cpu").manual_seed(PARAMS["seed"]),
).frames[0]
export_to_video(frames, "/kaggle/working/out.mp4", fps=FPS)
# Mesure lue dans le journal du noyau : mémoire GPU maximale, taille réelle et durée depuis le début du script.
print(f"SPM_METRICS vram_alloc_gio={torch.cuda.max_memory_allocated() / 2**30:.2f} vram_reserved_gio={torch.cuda.max_memory_reserved() / 2**30:.2f} "
      f"taille={width}x{height} secondes={time.time() - START:.0f} ram_max_gio={resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 2**20:.2f}", flush=True)
