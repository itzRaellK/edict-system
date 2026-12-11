#!/usr/bin/env bash
set -Eeuo pipefail

trap 'jobs -pr | xargs -r kill 2>/dev/null || true' EXIT
EDICT_RUNTIME_DIR=$(mktemp -d /tmp/edict-l40s-XXXXXX)
export EDICT_RUNTIME_DIR
python3 -u /workspace/edict-runtime/l40s-cache-v1.py qwen
python3 -u /workspace/edict-runtime/l40s-cache-v1.py gpt &
download_pid=$!

vllm serve "$EDICT_RUNTIME_DIR/qwen" --served-model-name Qwen/Qwen2.5-VL-7B-Instruct --host 0.0.0.0 --port 8000 --max-model-len 32768 --gpu-memory-utilization 0.52 --safetensors-load-strategy prefetch --limit-mm-per-prompt.image 10 &
qwen_pid=$!
ready=0
for ((attempt=0; attempt<150; attempt++)); do
  if ! kill -0 "$qwen_pid" 2>/dev/null; then
    wait "$qwen_pid"
    exit 1
  fi
  if python3 -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=2)" 2>/dev/null; then
    ready=1
    break
  fi
  sleep 4
done
test "$ready" = 1
wait "$download_pid"
vllm serve /workspace/edict-model-cache/gpt-oss-20b-6cee5e81 --served-model-name openai/gpt-oss-20b --host 0.0.0.0 --port 8001 --max-model-len 32768 --gpu-memory-utilization 0.42 --safetensors-load-strategy prefetch &
wait -n
