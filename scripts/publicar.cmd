@echo off
rem Publica la pizarra en internet (link https://*.trycloudflare.com). Cerra esta ventana para apagarla.
chcp 65001 >nul
title Walden Pizarra - PUBLICADA (cerra esta ventana para apagarla)
set "PATH=C:\Program Files\nodejs;%PATH%"
cd /d "%~dp0.."
node scripts\publicar.mjs
echo.
pause
