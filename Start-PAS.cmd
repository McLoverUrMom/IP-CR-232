@echo off
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0scripts\demo.ps1" Start
if errorlevel 1 (
    pause
    exit /b 1
)
