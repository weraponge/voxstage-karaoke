@echo off
title VoxStage Karaoke Studio
cd /d "%~dp0"
where python >nul 2>nul
if %errorlevel%==0 (
  echo Starting VoxStage Karaoke on http://localhost:8090 ...
  start "" http://localhost:8090
  python -m http.server 8090
) else (
  echo Opening VoxStage Karaoke directly in your browser...
  start "" "%~dp0index.html"
)
