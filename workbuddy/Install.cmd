@echo off
chcp 65001 >nul
cd /d "%~dp0"
"%~dp0runtime\node.exe" "%~dp0workbuddy\install.mjs"
if errorlevel 1 echo Installation failed. See the message above.
pause
