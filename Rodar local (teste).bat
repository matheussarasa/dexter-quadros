@echo off
rem Sobe o site neste PC para teste. Com ?local, roda no modo local sem mexer no banco.
cd /d "%~dp0"
start "" "http://localhost:8790/web/?local"
python -m http.server 8790
