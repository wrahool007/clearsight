@echo off
setlocal
cd /d "%~dp0"
title Clearsight

echo.
echo   Clearsight is starting...
echo.

rem Find Python. "py" is the Windows launcher and the most reliable;
rem "python" works when it is on PATH; "python3" covers the rest.
set PY=
for %%C in (py python python3) do (
  if not defined PY (
    %%C -c "import sys" >nul 2>&1 && set PY=%%C
  )
)

if not defined PY (
  echo   Python was not found on this computer.
  echo.
  echo   Install it from https://www.python.org/downloads/
  echo   and tick "Add Python to PATH" during setup.
  echo.
  pause
  exit /b 1
)

rem Port 8000 is often taken by something else; step along until one is free.
set PORT=8000
:findport
netstat -an | findstr /c:":%PORT% " | findstr /i "LISTENING" >nul 2>&1
if not errorlevel 1 (
  set /a PORT=%PORT%+1
  if %PORT% LSS 8020 goto findport
)

echo   Open this in your browser:  http://localhost:%PORT%
echo   Allow camera access when asked.
echo.
echo   Leave this window open while you use the tool.
echo   Close it, or press Ctrl+C, when you are finished.
echo.

start "" http://localhost:%PORT%
%PY% -m http.server %PORT%
pause
