@echo off
title SignifyFace
cd /d "%~dp0"
echo.
echo  ===========================================
echo   SignifyFace -- Starting Application
echo  ===========================================

set PY=
for %%p in (python3 python py) do (
  %%p --version >nul 2>&1 && set PY=%%p && goto :found
)
echo ERROR: Python not found. Install from https://python.org
pause & exit /b 1
:found
echo   Python: OK (%PY%)

if not exist "venv\" ( echo   Creating venv... & %PY% -m venv venv )
call venv\Scripts\activate.bat 2>nul
echo   Venv: active

%PY% -c "import flask,cv2,sklearn,numpy,skimage" >nul 2>&1
if errorlevel 1 ( echo   Installing deps... & pip install -q -r requirements.txt )
echo   Packages: OK

for %%p in (5000 5001 3000) do (
  for /f "tokens=5" %%a in ('netstat -aon 2^>nul ^| findstr :%%p') do taskkill /PID %%a /F >nul 2>&1
)

echo.
echo   Starting backend...
start "SignifyFace Backend" /min cmd /c "%PY% app.py"
timeout /t 5 /nobreak >nul

echo   Starting frontend...
start "SignifyFace Frontend" /min cmd /c "cd frontend && %PY% -m http.server 3000"
timeout /t 2 /nobreak >nul

echo   Opening browser...
start "" "http://localhost:3000"

echo.
echo  ===========================================
echo   SignifyFace is RUNNING
echo   http://localhost:3000
echo   Close backend/frontend windows to stop.
echo  ===========================================
pause
