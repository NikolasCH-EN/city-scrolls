@echo off
cd /d "%~dp0"
echo Keep this window open. Close it to stop.
if not exist node_modules\.bin\vite.cmd call npm install
call npm run dev -- --open
echo If the port is already in use, open http://127.0.0.1:8780 - it is probably running in another window.
pause
