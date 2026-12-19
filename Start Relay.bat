@echo off
rem Double-click to start Relay on Windows.
title Relay
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Relay needs Node.js. Opening the download page: install the LTS version, then double-click Start Relay again.
  start "" "https://nodejs.org/en/download"
  pause
  exit /b 1
)
node scripts\launch.mjs
if errorlevel 1 pause
