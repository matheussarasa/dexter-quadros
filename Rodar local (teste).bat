@echo off
rem Sobe o site neste PC para teste. Sem banco configurado em web\config.js, roda no modo local.
cd /d "%~dp0"
start "" "http://localhost:8790/web/"
python -m http.server 8790
