@echo off
title Trickcal Chibi Go Hub ^& Playground
chcp 65001 >nul
cls

echo =======================================================
echo   ⭐ Trickcal Chibi Go! Spine Hub ^& Playground ⭐
echo =======================================================
echo.

where python >nul 2>nul
if %ERRORLEVEL% neq 0 (
    echo [ERROR] Python is not installed or not in PATH!
    pause
    exit /b 1
)

echo [*] Starting Trickcal local server...
python server.py

pause
