@echo off
cd /d "%~dp0"
backend\.venv\Scripts\python.exe backend\history.py --collect
pause
