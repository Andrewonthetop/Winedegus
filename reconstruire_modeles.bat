@echo off
rem Regenere tous les modeles 3D du musee (etiquettes, bouteilles, verres, personnages).
rem Necessite : Python avec Pillow (Anaconda) et Blender 5.3 portable.
cd /d "%~dp0"
set "BLENDER=%LOCALAPPDATA%\Programs\Blender\blender-5.3.0-windows-x64\blender.exe"
if not exist "%BLENDER%" (
  echo Blender introuvable : %BLENDER%
  echo Modifiez la ligne "set BLENDER=..." de ce fichier.
  pause & exit /b 1
)
echo [1/4] Etiquettes, bouchons et vignettes...
python blender\etiquettes.py || goto erreur
echo [2/4] Bouteilles et verres (quelques minutes)...
"%BLENDER%" -b --factory-startup -P blender\construire_bouteilles.py -- --no-render || goto erreur
echo [3/4] Sommelier de base (Lucas, Camille)...
"%BLENDER%" -b --factory-startup -P blender\construire_pnj.py || goto erreur
echo [4/4] Olivier : visage de la photo, puis squelette et animations...
"%BLENDER%" -b --factory-startup -P blender\visage_olivier.py || goto erreur
"%BLENDER%" -b --factory-startup -P blender\construire_olivier_tripo.py || goto erreur
echo.
echo Termine ! Relancez le musee avec lancer_musee.bat
pause
exit /b 0
:erreur
echo.
echo Une etape a echoue (voir les messages ci-dessus).
pause
exit /b 1
