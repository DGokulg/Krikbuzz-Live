@echo off
cd /d "%~dp0"
if not exist .local mkdir .local
node configure.mjs --evaluation || goto error
wsl.exe -d Krikbuzz -u root -- bash ./evaluation.sh
if errorlevel 1 goto error
echo Keep this window open to keep WSL active.
wsl.exe -d Krikbuzz -u root -- docker wait krikbuzz-evaluation-link
exit /b 0
:error
echo Evaluation startup failed. Check README.md and the console above.
pause
exit /b 1
