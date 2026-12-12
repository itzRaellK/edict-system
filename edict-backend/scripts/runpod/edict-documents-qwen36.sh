#!/bin/sh
set -eu

: "${LLAMA_API_KEY:?inference key required}"
export LLAMA_API_KEY

revision=52f9f9b8052fb9c8b69bba4a95eda0f319ac3d2a
repository="https://huggingface.co/ggml-org/Qwen3.6-35B-A3B-GGUF/resolve/$revision"
model_dir="/workspace/edict-models/qwen3.6-35b-a3b/$revision"
seed_dir=${EDICT_PUBLIC_WEIGHT_SEED:-}
weights=Qwen3.6-35B-A3B-Q4_K_M.gguf
projector=mmproj-Qwen3.6-35B-A3B-Q8_0.gguf

ensure_file() {
  file=$1
  size=$2
  sha=$3
  target="$model_dir/$file"
  marker="$target.$sha.verified"

  if [ -f "$marker" ] && [ -f "$target" ] && [ "$(stat -c %s "$target")" = "$size" ]; then
    return
  fi

  tmp=$(mktemp "$model_dir/$file.XXXXXX")
  trap 'rm -f "$tmp"' EXIT
  if [ -n "$seed_dir" ] && [ -f "$seed_dir/$file" ] && [ "$(stat -c %s "$seed_dir/$file")" = "$size" ]; then
    cp --reflink=auto "$seed_dir/$file" "$tmp"
  fi
  if ! printf '%s  %s\n' "$sha" "$tmp" | sha256sum --check --status; then
    curl --fail --silent --show-error --location --retry 2 --connect-timeout 20 \
      --max-time 1200 --output "$tmp" "$repository/$file"
  fi
  printf '%s  %s\n' "$sha" "$tmp" | sha256sum --check --status
  mv -f "$tmp" "$target"
  touch "$marker"
  trap - EXIT
}

mkdir -p "$model_dir"
ensure_file "$weights" 20542732576 f4ffe03c9139e6a905a5d346f77d9fabdd179367c3280dfd005d1e75ca5ed8c8
ensure_file "$projector" 614194304 904cbf8c8e876220066ab3bf676c7efa40f3da372276fdaf8b01d2fb2a37a51d

exec /app/llama-server \
  --model "$model_dir/$weights" --mmproj "$model_dir/$projector" \
  --alias ggml-org/Qwen3.6-35B-A3B-GGUF-Q4_K_M \
  --host 0.0.0.0 --port 8000 \
  --load-mode none --lazy-mode off --n-gpu-layers all \
  --ctx-size 131072 --parallel 8 --flash-attn on \
  --cache-type-k q8_0 --cache-type-v q8_0 --reasoning off
