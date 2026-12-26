@echo off
cd /d "%~dp0"
call node configure.mjs || goto fail
wsl.exe -d Krikbuzz -u root -- bash ./docker-start.sh
if errorlevel 1 goto fail
echo Open http://127.0.0.1:3100 and leave this console open.
wsl.exe -d Krikbuzz -u root -- docker compose logs --tail 5 -f proxy
exit /b 0
:fail
echo Check Docker, WSL and .env settings in README.md.
pause
exit /b 1
