@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 18 이상이 필요합니다. BUILD_WINDOWS.bat로 설치 앱을 만들거나 Node.js를 설치하세요.
  pause
  exit /b 1
)
if not exist node_modules\electron\dist\electron.exe (
  echo 데스크톱 실행 파일이 아직 설치되지 않았습니다.
  echo 먼저 BUILD_WINDOWS.bat을 실행해 Windows 앱을 빌드하세요.
  pause
  exit /b 1
)
call npm run desktop
