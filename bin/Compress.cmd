@echo off
setlocal DisableDelayedExpansion
chcp 65001 >nul
node "%~dp0..\video.mjs" compress --ask %*
set "result=%errorlevel%"
if not "%result%"=="0" pause
if "%~1"=="" pause
exit /b %result%
