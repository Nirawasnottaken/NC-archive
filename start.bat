@echo off
setlocal enabledelayedexpansion
title Nirva Photos - Personal Photo & Video Cloud

echo ========================================================
echo               NIRVA PHOTOS - SERVER LAUNCHER            
echo       Self-Hosted Google Photos Clone Cloud Server      
echo ========================================================
echo.

:: Add portable node and ffmpeg to path if present
if exist "%LOCALAPPDATA%\Programs\nodejs" (
    set "PATH=%LOCALAPPDATA%\Programs\nodejs;%PATH%"
)

:: Verify python
python --version >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Python is not installed or not in PATH!
    echo Please install Python 3.10+ from python.org
    pause
    exit /b 1
)

:: Build frontend if not built yet
if not exist "frontend\dist\index.html" (
    echo [INFO] First time setup: Building frontend interface...
    cd frontend
    call npm run build
    cd ..
)

echo.
echo [OK] Backend server is starting on port 8000...
echo.
echo ========================================================
echo   ACCESS NIRVA PHOTOS FROM YOUR BROWSER:
echo.
echo   Local PC:    http://localhost:8000
for /f "tokens=4" %%a in ('route print^|find " 0.0.0.0"') do (
    set "INTERFACE_IP=%%a"
)
if defined INTERFACE_IP (
    echo   Home Wi-Fi:  http://!INTERFACE_IP!:8000
) else (
    echo   Home Wi-Fi:  http://192.168.29.145:8000
)
echo ========================================================
echo.
echo Press CTRL+C in this window to stop the server.
echo.

python backend\run.py
pause
