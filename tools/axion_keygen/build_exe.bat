@echo off
chcp 65001 >nul
echo === AXION ERP Offline License Generator — Windows EXE Builder ===
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
python -m unittest test_vault_core.py
if errorlevel 1 (
  echo [ERROR] Tests failed. Aborting EXE build.
  pause
  exit /b 1
)
python -m PyInstaller --noconfirm --clean AXION_License_Generator.spec
if errorlevel 1 (
  echo [ERROR] PyInstaller build failed.
  pause
  exit /b 1
)
echo.
echo [OK] Build complete: dist\AXION_License_Generator.exe
echo Place AXION_License_Generator.exe in your private owner folder and double-click to start.
pause
