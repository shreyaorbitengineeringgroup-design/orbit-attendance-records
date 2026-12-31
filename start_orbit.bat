@echo off
title Orbit Attendance Launcher
cd /d "%~dp0"

echo Starting Orbit Attendance (Backend + Frontend + Biometric Sync)...
echo.

REM 1. Django Backend (Port 11568)
start "Orbit Backend (11568)" cmd /k "cd /d ""%~dp0backend"" && set ""DJANGO_DEBUG=True"" && .venv\Scripts\python.exe manage.py runserver 127.0.0.1:11568"

REM Wait 2 seconds so backend binds before sync starts
timeout /t 2 /nobreak >nul

REM 2. React / Vite Frontend (Port 11567)
start "Orbit Frontend (11567)" cmd /k "cd /d ""%~dp0frontend"" && npm run dev -- --host 0.0.0.0 --port 11567"

REM 3. Biometric Sync Bridge (reads 192.168.1.202 -> pushes to 11568)
start "Orbit Biometric Sync" cmd /k "cd /d ""%~dp0"" && set ""ORBIT_ADMS_URL=http://127.0.0.1:11568/iclock/cdata"" && py scripts\zkteco_to_orbit.py"

echo.
echo All services launched in separate windows!
echo Open in browser: http://localhost:11567
echo.
pause
