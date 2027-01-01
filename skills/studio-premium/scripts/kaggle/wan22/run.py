# run.py: Wan 2.2 TI2V-5B (Apache-2.0) image-to-video on a Kaggle T4. Template: media.mjs replaces the two base64 markers.
# Diffusers-format repository: the original repository holds .pth weights, here only safetensors are loaded. No remote code is executed.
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
# No tiled VAE: with diffusers 0.35.1, tiled_encode skips the 2x2 patching of the 2.2 VAE ("12 channels" error, real test).

image = Image.open(glob.glob("/kaggle/input/**/input.png", recursive=True)[0]).convert("RGB")
# 480p: area of about 832x480, at the start image's ratio, dimensions multiple of 32.
ratio = image.height / image.width
height = round((480 * 832 * ratio) ** 0.5 / 32) * 32
width = round((480 * 832 / ratio) ** 0.5 / 32) * 32
image = image.resize((width, height), Image.LANCZOS)

# The prompt is encoded first, then the text encoder (about 11 GiB) leaves the GPU: diffusers' offload chain
# would keep it there while the VAE encodes the image (out of memory on a T4, real test).
with torch.no_grad():  # without it, encoding outside the pipeline keeps the graph and saturates the T4
    prompt_embeds, negative_prompt_embeds = pipe.encode_prompt(prompt=PARAMS["prompt"], negative_prompt="", device=torch.device("cuda"))
# The text encoder (11 GiB) is no longer needed. It is removed before re-setting the offload hooks, otherwise they keep it in RAM
# and the kernel is killed for lack of memory at decoding (real test).
pipe.text_encoder = None
pipe.maybe_free_model_hooks()
gc.collect()
torch.cuda.empty_cache()
print("SPM_RAM " + " ".join(l for l in open("/proc/meminfo").read().splitlines() if l.startswith(("MemTotal", "MemAvailable"))), flush=True)

# The offload chain does not move the VAE out (about 3 GiB in float32) after encoding the image: without this hook, denoising
# saturates the T4 (real test). Decoding brings it back onto the GPU.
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
# Measurement read from the kernel log: peak GPU memory, actual size and time since the script started.
print(f"SPM_METRICS vram_alloc_gio={torch.cuda.max_memory_allocated() / 2**30:.2f} vram_reserved_gio={torch.cuda.max_memory_reserved() / 2**30:.2f} "
      f"size={width}x{height} seconds={time.time() - START:.0f} ram_max_gio={resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 2**20:.2f}", flush=True)
