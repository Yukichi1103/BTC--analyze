@echo off
cd /d "%~dp0"
if not exist node_modules call npm install
start "BTC AI Analyzer" cmd /k npm run dev
timeout /t 3 /nobreak >nul
start http://localhost:3000
