@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js 18 or newer is required.
  echo Install Node.js LTS from https://nodejs.org/
  pause
  exit /b 1
)
where npm >nul 2>nul
if errorlevel 1 (
  echo [ERROR] npm was not found. Reinstall Node.js LTS.
  pause
  exit /b 1
)
echo Clean installing locked desktop packaging dependencies...
call npm ci
if errorlevel 1 goto failed
echo Running gameplay, renderer, terrain, and asset regression tests...
call npm test
if errorlevel 1 goto failed
echo Building Windows installer and portable application...
call npm run dist:win
if errorlevel 1 goto failed
echo.
echo Build complete. Open the release folder.
pause
exit /b 0
:failed
echo.
echo [ERROR] Windows packaging failed. See the messages above.
pause
exit /b 1
