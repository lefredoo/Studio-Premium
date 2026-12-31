# trellis_app.py : objet 3D (GLB) depuis une image détourée, TRELLIS.2-4B (MIT) sur Modal. Lancé par media.mjs :
#   modal run trellis_app.py::main --image objet.png --out objet.glb --seed 0
# Deux dépendances non commerciales de l'amont sont écartées :
#  - briaai/RMBG-2.0 (détourage, CC BY-NC) : remplacé par un refus, l'image doit déjà avoir un fond transparent ;
#  - nvdiffrast (cuisson des textures, licence NVIDIA non commerciale) : non installé. Le GLB porte des couleurs par sommet.
# DINOv3 (licence DINOv3, accès à demander) se télécharge avec le secret Modal « studio-premium-hf » (HF_TOKEN), créé par l'utilisateur sur Modal.
# Le timeout borne la dépense : timeout, GPU et mémoire doivent rester égaux à ESTIMATES.mesh (media-core.mjs).
from pathlib import Path

import modal

TRELLIS_REPO = "microsoft/TRELLIS.2-4B"
TRELLIS_REVISION = "af44b45f2e35a493886929c6d786e563ec68364d"
DECODER_REPO = "microsoft/TRELLIS-image-large"
DECODER_REVISION = "25e0d31ffbebe4b5a97464dd851910efc3002d96"
DINO_REPO = "facebook/dinov3-vitl16-pretrain-lvd1689m"
DINO_REVISION = "ea8dc2863c51be0a264bab82070e3e8836b02d51"
CODE_COMMIT = "75fbf0183001ed9876c8dbb35de6b68552ee08bd"
CUMESH_COMMIT = "12289e1062f0603f2f0d0771b02e1395d247f26f"
FLEXGEMM_COMMIT = "6dd94a859c26ee8246888502eada3dd8ad85532e"
UTILS3D_COMMIT = "9a4eb15e4021b67b12c460c7057d642626897ec8"
TRELLIS_DIR, DECODER_DIR, DINO_DIR = "/weights/trellis2", "/weights/trellis-image-large", "/weights/dinov3"


def download():
    import json

    from huggingface_hub import snapshot_download

    snapshot_download(TRELLIS_REPO, revision=TRELLIS_REVISION, local_dir=TRELLIS_DIR, allow_patterns=["pipeline.json", "ckpts/*.json", "ckpts/*.safetensors"])
    snapshot_download(DECODER_REPO, revision=DECODER_REVISION, local_dir=DECODER_DIR, allow_patterns=["ckpts/ss_dec_conv3d_16l8_fp16.*"])
    snapshot_download(DINO_REPO, revision=DINO_REVISION, local_dir=DINO_DIR, allow_patterns=["*.json", "*.safetensors"])
    # pipeline.json désigne d'autres dépôts sans révision : on le fait pointer sur les copies locales figées.
    path = Path(TRELLIS_DIR, "pipeline.json")
    config = json.loads(path.read_text())
    config["args"]["models"]["sparse_structure_decoder"] = f"{DECODER_DIR}/ckpts/ss_dec_conv3d_16l8_fp16"
    config["args"]["image_cond_model"]["args"]["model_name"] = DINO_DIR
    path.write_text(json.dumps(config))


LOCK = Path(__file__).with_name("requirements.lock.txt")
# Dans le conteneur le fichier n'est pas présent : l'image est déjà construite.
pins = [l.strip() for l in LOCK.read_text().splitlines() if l.strip() and not l.startswith("#")] if LOCK.exists() else []
torch_pins = [p for p in pins if p.split("==")[0] in ("torch", "torchvision")]
late_pins = [p for p in pins if p.startswith("flash-attn==")]
base_pins = [p for p in pins if p not in torch_pins + late_pins]

image = (
    modal.Image.from_registry("nvidia/cuda:12.4.1-devel-ubuntu22.04", add_python="3.11")
    .apt_install("git", "build-essential", "clang", "libjpeg-dev", "libgl1", "libglib2.0-0")
    .env({"CUDA_HOME": "/usr/local/cuda", "FORCE_CUDA": "1", "TORCH_CUDA_ARCH_LIST": "8.0"})
    .pip_install(*torch_pins, index_url="https://download.pytorch.org/whl/cu124")
    .pip_install(*base_pins, "setuptools", "wheel")
    .run_commands(
        *[f"pip install --no-build-isolation {p}" for p in late_pins],
        f"pip install --no-deps git+https://github.com/EasternJournalist/utils3d.git@{UTILS3D_COMMIT}",
        f"git clone https://github.com/microsoft/TRELLIS.2.git /opt/trellis2 && cd /opt/trellis2 && git checkout {CODE_COMMIT} && git submodule update --init --recursive",
        f"git clone https://github.com/JeffreyXiang/CuMesh.git /opt/cumesh && cd /opt/cumesh && git checkout {CUMESH_COMMIT} && git submodule update --init --recursive && pip install --no-build-isolation --no-deps .",
        f"git clone https://github.com/JeffreyXiang/FlexGEMM.git /opt/flexgemm && cd /opt/flexgemm && git checkout {FLEXGEMM_COMMIT} && git submodule update --init --recursive && pip install --no-build-isolation --no-deps .",
        "pip install --no-build-isolation --no-deps /opt/trellis2/o-voxel",
    )
    .run_function(download, secrets=[modal.Secret.from_name("studio-premium-hf", required_keys=["HF_TOKEN"])])
)
app = modal.App("studio-premium-trellis2", image=image)


class _NoBackgroundRemoval:
    def __init__(self, *args, **kwargs):
        pass

    def __call__(self, *args, **kwargs):
        raise RuntimeError("image sans fond transparent : détourage non commercial désactivé")

    def to(self, *args, **kwargs):
        return self

    cpu = cuda = to


@app.function(gpu="A100-40GB", memory=32768, timeout=600, startup_timeout=600, retries=0, max_containers=1, scaledown_window=2)
def generate(picture: bytes, seed: int) -> bytes:
    import io
    import resource
    import sys
    import time
    import types

    # o_voxel importe nvdiffrast au chargement : module vide, rien de non commercial n'est exécuté.
    stub = types.ModuleType("nvdiffrast")
    stub.torch = types.ModuleType("nvdiffrast.torch")
    sys.modules["nvdiffrast"], sys.modules["nvdiffrast.torch"] = stub, stub.torch
    sys.path.insert(0, "/opt/trellis2")

    import numpy as np
    import torch
    import trimesh
    from PIL import Image
    from trellis2.pipelines import Trellis2ImageTo3DPipeline, rembg

    rembg.BiRefNet = _NoBackgroundRemoval
    t0 = time.monotonic()
    pipeline = Trellis2ImageTo3DPipeline.from_pretrained(TRELLIS_DIR)
    pipeline.cuda()
    t1 = time.monotonic()
    mesh = pipeline.run(Image.open(io.BytesIO(picture)).convert("RGBA"), seed=seed)[0]
    mesh.simplify(200000)

    colors = mesh.query_attrs(mesh.vertices)[:, mesh.layout["base_color"]].clamp(0, 1).cpu().numpy()
    colors = np.where(colors <= 0.04045, colors / 12.92, ((colors + 0.055) / 1.055) ** 2.4)  # sRGB vers linéaire (COLOR_0 du glTF)
    vertices = mesh.vertices.cpu().numpy()[:, [0, 2, 1]] * np.array([1, 1, -1])  # Z vers Y en haut
    result = trimesh.Trimesh(vertices=vertices, faces=mesh.faces.cpu().numpy(), vertex_colors=(colors * 255).round().astype(np.uint8), process=False)
    print(f"mesures : chargement {t1 - t0:.0f} s, calcul {time.monotonic() - t1:.0f} s, VRAM {torch.cuda.max_memory_allocated() / 2**30:.2f} Gio alloués, "
          f"{torch.cuda.max_memory_reserved() / 2**30:.2f} réservés, RAM {resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 2**20:.2f} Gio", flush=True)
    return result.export(file_type="glb")


@app.local_entrypoint()
def main(image: str, out: str, seed: int = 0):
    Path(out).write_bytes(generate.remote(Path(image).read_bytes(), seed))
