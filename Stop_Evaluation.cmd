@echo off
cd /d "%~dp0"
wsl.exe -d Krikbuzz -u root -- docker stop krikbuzz-evaluation-link
wsl.exe -d Krikbuzz -u root -- docker compose -p krikeval --env-file .local/eval.env -f compose.yaml -f compose.ai.yaml -f compose.eval.yaml stop
