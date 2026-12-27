@echo off
REM run-weekly.bat - run by scheduled task UlmadnaSiseRefresh every Monday 10:30
REM Rebuilds the site's real-estimate data (sise pages, calculator price book, estimate compare card),
REM checks it, and pushes to master only when every check passes. Details: start.mjs, refresh.mjs.
REM NOTE: ASCII ONLY in this file (Korean text in .bat files breaks scheduled runs).
chcp 65001 >nul
cd /d "%~dp0"
if not exist logs mkdir logs
echo ===== %DATE% %TIME% ===== >> logs\weekly.log
node start.mjs %* >> logs\weekly.log 2>&1
exit /b %ERRORLEVEL%
