#!/usr/bin/env bash
set -euo pipefail
if ! docker info >/dev/null 2>&1; then service docker start; fi
files=(-f compose.yaml)
if grep -Eq '^AI_API_KEY=[^[:space:]]+' .env; then
  echo "Checking Groq access before switching providers"
  docker run --rm --env-file .env -v "$PWD/tests/groq.mjs:/groq.mjs:ro" node:24-bookworm-slim node /groq.mjs
else
  echo "Using local Qwen inference"
  files+=(-f compose.ai.yaml)
  model=/opt/krikbuzz/qwen.gguf
  mkdir -p /opt/krikbuzz
  if [[ ! -s "$model" ]]; then
    curl --fail --location --retry 2 https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf -o "$model.part"
    echo "6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e  $model.part" | sha256sum -c -
    mv "$model.part" "$model"
  fi
  echo "6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e  $model" | sha256sum -c -
  docker compose "${files[@]}" up -d model
fi
docker compose "${files[@]}" build migrate speech
docker compose "${files[@]}" up -d
curl -fsS --retry 8 --retry-delay 2 --retry-connrefused http://127.0.0.1:3100/api/ready
echo
