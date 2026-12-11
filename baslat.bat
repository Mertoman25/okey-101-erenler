@echo off
title Okey 101 Erenler
echo Okey 101 Erenler baslatiliyor...
start "" "http://localhost:8101"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0baslat.ps1" -Port 8101
pause
