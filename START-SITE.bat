@echo off
chcp 65001 >nul
title MULTILEVEL - Sayt ishga tushmoqda...
cd /d "%~dp0"
set "PATH=%LOCALAPPDATA%\node-portable\node-v22.12.0-win-x64;%PATH%"
echo.
echo  MULTILEVEL sayti ishga tushmoqda...
echo  10 soniya kuting, keyin brauzerda oching: http://localhost:3000
echo.
echo  Yopish uchun: shu oynani yoping yoki CTRL+C bosing.
echo.
npm.cmd run dev
pause
