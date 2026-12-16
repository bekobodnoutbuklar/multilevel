# MULTILEVEL - Vercel deploy helper
# Reads secrets from .env.local (never prints them), logs in to Vercel,
# links/creates the project, uploads env vars, then deploys to production.
$ErrorActionPreference = 'Continue'
$env:Path = "$env:LOCALAPPDATA\node-portable\node-v22.12.0-win-x64;$env:Path"
Set-Location $PSScriptRoot

$vars = @{}
Get-Content .env.local | ForEach-Object {
  if ($_ -match '^\s*([^#][^=]*)=(.*)$') { $vars[$matches[1].Trim()] = $matches[2].Trim() }
}

Write-Host ''
Write-Host '1) Vercel login (browser ochiladi, kiring)...' -ForegroundColor Cyan
& npx.cmd -y vercel@latest login

Write-Host ''
Write-Host '2) Loyihani ulang: "Create new project" tanlang, nom: multilevel, qolganiga Enter.' -ForegroundColor Cyan
& npx.cmd -y vercel@latest link

Write-Host ''
Write-Host '3) Kalitlar Vercel ga yuklanmoqda (.env.local dan)...' -ForegroundColor Cyan
foreach ($name in @('NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY')) {
  $val = $vars[$name]
  if ($val) {
    $val | & npx.cmd -y vercel@latest env add $name production
    Write-Host "  $name yuborildi (agar 'already exists' chiqsa, avval yuklangani bor - yaxshi)."
  }
}

Write-Host ''
Write-Host '4) Internetga chiqarilmoqda...' -ForegroundColor Cyan
& npx.cmd -y vercel@latest --prod

Write-Host ''
Write-Host 'Tayyor! Chiqqan https manzilni menga yuboring.' -ForegroundColor Green
pause
