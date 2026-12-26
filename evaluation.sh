#!/usr/bin/env bash
set -euo pipefail
if ! docker info >/dev/null 2>&1; then service docker start; fi
test -f .local/eval.env
model=/opt/krikbuzz/qwen.gguf
mkdir -p /opt/krikbuzz
if [[ ! -s "$model" ]]; then
 curl --fail --location --retry 2 https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf -o "$model.part"
 echo "6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e  $model.part" | sha256sum -c -
 mv "$model.part" "$model"
fi
echo "6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e  $model" | sha256sum -c -
docker network inspect krikeval_edge >/dev/null 2>&1 || docker network create krikeval_edge
link=krikbuzz-evaluation-link
if ! docker inspect "$link" >/dev/null 2>&1; then
 docker run -d --name "$link" --network krikeval_edge cloudflare/cloudflared@sha256:1984c699f48667554b8249e4f4953bf3d217ec20a9f6974a3770fb79712087e4 tunnel --no-autoupdate --protocol http2 --url http://score-gateway:80
elif [[ "$(docker inspect -f '{{.State.Running}}' "$link")" != true ]]; then
 docker start "$link"
fi
started=$(docker inspect -f '{{.State.StartedAt}}' "$link")
url=""
for attempt in {1..40}; do
 url=$(docker logs --since "$started" "$link" 2>&1 | grep -Eo 'https://[a-z0-9-]+\.trycloudflare\.com' | tail -1 || true)
 [[ -n "$url" ]] && break
 sleep 1
done
test -n "$url" || { echo 'No public hostname issued'; exit 1; }
sed -i '/^ALLOWED_ORIGINS=/d; /^VAPID_SUBJECT=/d' .local/eval.env
printf '\nALLOWED_ORIGINS=%s,http://127.0.0.1:3200\nVAPID_SUBJECT=%s\n' "$url" "$url" >> .local/eval.env
stack=(docker compose -p krikeval --env-file .local/eval.env -f compose.yaml -f compose.ai.yaml -f compose.eval.yaml)
"${stack[@]}" build migrate speech
"${stack[@]}" up -d
docker exec krikeval-proxy-1 nginx -s reload
curl -fsS --retry 8 --retry-all-errors --retry-delay 2 "$url/api/ready"
echo
echo "Public evaluation link $url"
