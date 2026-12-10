@echo off
cd /d "%~dp0"
backend\.venv\Scripts\python.exe -m uvicorn main:app --app-dir backend --port 8000
