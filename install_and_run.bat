@echo off
setlocal
title 3D Traffic Simulation - Auto Setup & Launcher
cd /d "%~dp0"

echo ==================================================
echo   3D Traffic Simulation - Setup and Launcher
echo ==================================================
echo.

:: Check common Node.js install locations first
if exist "C:\Program Files\nodejs\node.exe" (
    set "PATH=C:\Program Files\nodejs;%PATH%"
)
if exist "%LOCALAPPDATA%\Programs\nodejs\node.exe" (
    set "PATH=%LOCALAPPDATA%\Programs\nodejs;%PATH%"
)

:: Check if Node.js is available
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [1/3] Node.js is not installed yet. Attempting automatic install via winget...
    where winget >nul 2>nul
    if %errorlevel% neq 0 (
        echo.
        echo Automatic install is unavailable because winget was not found.
        echo Opening https://nodejs.org/ in your browser.
        echo Please install the LTS version, then run this script again.
        start "" "https://nodejs.org/"
        pause
        exit /b 1
    )

    winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements

    if exist "C:\Program Files\nodejs\node.exe" (
        set "PATH=C:\Program Files\nodejs;%PATH%"
    )

    where node >nul 2>nul
    if %errorlevel% neq 0 (
        echo.
        echo Node.js installation finished or requires approval.
        echo Please double-click install_and_run.bat again to start the simulation.
        pause
        exit /b 1
    )
)

echo Node.js detected:
call node -v
echo npm detected:
call npm -v
echo.

if not exist "node_modules" (
    echo [2/3] Installing project dependencies ^(Three.js and Vite^)...
    call npm install
    if %errorlevel% neq 0 (
        echo.
        echo ERROR: npm install failed. Check your internet connection and try again.
        pause
        exit /b 1
    )
) else (
    echo [2/3] Dependencies already installed.
)

echo.
echo [3/3] Starting 3D Traffic Simulation dev server...
echo Press Ctrl+C in this window to stop the server.
echo.
call npm run dev
pause
