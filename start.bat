@echo off
echo ========================================================
echo   Starting India Options Real-Time Trading Dashboard
echo ========================================================
echo.
cd /d "%~dp0"
start http://localhost:3030
node server.js
pause
