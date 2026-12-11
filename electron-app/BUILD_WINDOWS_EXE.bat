@echo off
title Chrome Profile Manager Pro - Windows Installer Builder
echo ============================================================
echo   Chrome Profile Manager Pro - Windows 10/11 EXE Builder
echo ============================================================
echo.
where node >nul 2>nul
if %errorlevel% neq 0 (
  echo [ERROR] Node.js 20+ is required. Install from https://nodejs.org
  pause
  exit /b 1
)

echo [1/3] Installing desktop dependencies...
call npm install
if %errorlevel% neq 0 goto :err

echo [2/3] Building TypeScript + React desktop bundle...
call npm run build
if %errorlevel% neq 0 goto :err

echo [3/3] Packaging Windows Installer (.exe) and Portable (.exe)...
call npx electron-builder --win nsis portable
if %errorlevel% neq 0 goto :err

echo.
echo [SUCCESS] Windows installers generated in: dist-installer\
explorer dist-installer
pause
exit /b 0

:err
echo.
echo [FAILED] Build encountered an error. Check logs above.
pause
exit /b 1
