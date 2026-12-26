@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Install Node.js 24 first. & pause & exit /b 1)
if not exist node_modules\.prisma\client\index.js (
 call npm.cmd ci || goto fail
 call npm.cmd run setup || goto fail
)
if not exist dist\index.html (
 call npm.cmd run build || goto fail
)
call npm.cmd start
if errorlevel 1 goto fail
exit /b 0
:fail
echo Startup failed. Check the messages above and README.md.
pause
exit /b 1
