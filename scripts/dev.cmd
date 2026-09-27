@echo off
rem Levanta el entorno de desarrollo (API :8787 + Vite :5173) aunque Node no este en el PATH heredado.
set "PATH=C:\Program Files\nodejs;%APPDATA%\npm;%PATH%"
cd /d "%~dp0.."
npm run dev
