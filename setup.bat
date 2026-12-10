@echo off
cd /d "%~dp0"
echo Installing frontend dependencies...
call npm install
echo Setup completed. Double-click start.bat to launch.
pause
