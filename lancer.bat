@echo off
chcp 65001 >nul
title Flip 7 - serveur local
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Node.js n'est pas installe sur ce PC.
  echo  Installe la version LTS depuis la page qui va s'ouvrir,
  echo  puis double-clique a nouveau sur lancer.bat.
  echo.
  start https://nodejs.org/fr/download
  pause
  exit /b
)
start "" http://localhost:7777
node server.js
pause
