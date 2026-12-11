import json
import os
import sys
from pathlib import Path

workspace = Path("/workspace")
runtime = Path(os.environ["EDICT_RUNTIME_DIR"])
qwen_source = Path(os.environ["HF_HOME"]) / "hub" / "models--Qwen--Qwen2.5-VL-7B-Instruct" / "blobs"
gpt_destination = workspace / "edict-model-cache" / "gpt-oss-20b-6cee5e81"

def prepare_qwen(manifest):
    directory = runtime / "qwen"
    directory.mkdir(parents=True, exist_ok=True)
    for item in manifest:
        blob = qwen_source / item["blob"]
        if blob.stat().st_size != item["size"] or item["size"] == 0:
            raise OSError(f"Invalid model cache blob for {item['path']}")
        if item["path"].endswith(".json"):
            json.loads(blob.read_bytes())
        if item["path"].endswith(".safetensors"):
            with blob.open("rb") as weights:
                length = int.from_bytes(weights.read(8), "little")
                if not 0 < length < min(item["size"] - 8, 2_000_000):
                    raise OSError(f"Invalid weights header in {item['path']}")
                json.loads(weights.read(length))
        (directory / item["path"]).symlink_to(blob)
    print(f"edict.l40s.qwen_cache_ready files={len(manifest)}", flush=True)

def download_gpt():
    os.environ["HF_HOME"] = str(runtime / "hf")
    os.environ["HF_XET_CACHE"] = str(runtime / "xet")
    from huggingface_hub import snapshot_download
    snapshot_download(
        repo_id="openai/gpt-oss-20b",
        revision="6cee5e81ee83917806bbde320786a8fb61efebee",
        local_dir=gpt_destination,
        allow_patterns=["*.json", "*.jinja", "model-*.safetensors"],
        max_workers=3,
    )
    if not json.loads((gpt_destination / "config.json").read_bytes()):
        raise OSError("Missing GPT-OSS configuration")
    print("edict.l40s.gpt_cache_ready", flush=True)

if sys.argv[1] == "qwen":
    prepare_qwen(json.loads(Path("/workspace/edict-runtime/l40s-qwen-manifest-v1.json").read_bytes()))
elif sys.argv[1] == "gpt":
    download_gpt()
else:
    raise ValueError("Unknown model cache command")
