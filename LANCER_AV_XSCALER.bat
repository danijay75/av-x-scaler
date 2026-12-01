@echo off
chcp 65001 >nul
cd /d "%~dp0app"

if not exist "node_modules\electron\dist\electron.exe" (
  echo Electron introuvable dans "%~dp0app\node_modules\electron\dist\electron.exe".
  echo Lancez "npm install" dans le dossier app d'abord.
  pause
  exit /b 1
)

if not exist "dist-electron\main\index.js" (
  echo L'application n'est pas encore compilee. Compilation en cours...
  call npm run build
  if errorlevel 1 (
    pause
    exit /b 1
  )
)

start "" "node_modules\electron\dist\electron.exe" .
