@echo off
title Nirva Photos - One-Click Installer & Setup

echo ========================================================
echo             NIRVA PHOTOS - AUTOMATED SETUP              
echo ========================================================
echo.

if exist "%LOCALAPPDATA%\Programs\nodejs" (
    set "PATH=%LOCALAPPDATA%\Programs\nodejs;%PATH%"
)

echo [1/3] Installing Python dependencies...
python -m pip install -r backend\requirements.txt
if errorlevel 1 (
    echo [ERROR] Failed to install Python dependencies.
    pause
    exit /b 1
)

echo.
echo [2/3] Installing Frontend dependencies and building assets...
cd frontend
call npm install
call npm run build
cd ..

echo.
echo [3/3] Initializing database and media folder...
python -c "import sys; sys.path.insert(0, 'backend'); from app.database import init_db; from app.config import get_media_root; init_db(); print('Media root:', get_media_root())"

echo.
echo ========================================================
echo   SETUP COMPLETED SUCCESSFULLY!
echo   Double-click start.bat to run Nirva Photos.
echo ========================================================
echo.
pause
