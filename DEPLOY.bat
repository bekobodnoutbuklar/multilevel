@echo off
chcp 65001 >nul
title MULTILEVEL - Internetga chiqarish
cd /d "%~dp0"
powershell -ExecutionPolicy Bypass -File "%~dp0deploy.ps1"
pause
