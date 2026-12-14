@echo off
cd /d "%~dp0"
where corepack >nul 2>&1
if errorlevel 1 (
  call pnpm dev
) else (
  call corepack pnpm dev
)
pause
