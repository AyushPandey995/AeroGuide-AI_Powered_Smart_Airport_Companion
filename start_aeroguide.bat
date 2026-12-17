@echo off
rem AeroGuide launcher: opens the backend and frontend in two PowerShell windows.
set "SELF=%~f0"

start "AeroGuide Backend" powershell.exe -NoLogo -NoProfile -NoExit -ExecutionPolicy Bypass -Command "iex (((Get-Content -Raw -LiteralPath $env:SELF) -split '(?m)^#:SPLIT\r?$')[1])"
start "AeroGuide Frontend" powershell.exe -NoLogo -NoProfile -NoExit -ExecutionPolicy Bypass -Command "iex (((Get-Content -Raw -LiteralPath $env:SELF) -split '(?m)^#:SPLIT\r?$')[2])"
exit /b

#:SPLIT
# ---------- BACKEND ----------
$ErrorActionPreference = 'Stop'
Set-Location "C:\Users\ayush\Videos\AeroGuide\backend"

$listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 8014)
try { $listener.Start() } finally { $listener.Stop() }

$original = (Get-Item -LiteralPath '.\aeroguide.sqlite3').FullName
$originalHash = (Get-FileHash -LiteralPath $original -Algorithm SHA256).Hash
$originalTime = (Get-Item -LiteralPath $original).LastWriteTimeUtc

$scratch = New-Item -ItemType Directory -Force -Path (Join-Path (Split-Path -Parent (Get-Location).Path) '.verify')
$env:AEROGUIDE_REVIEW_DB = Join-Path $scratch.FullName ('aeroguide-del-' + [guid]::NewGuid().ToString('N') + '.sqlite3')
$reviewDb = $env:AEROGUIDE_REVIEW_DB

.\.venv\Scripts\python.exe -c "import sqlite3, sys; from pathlib import Path; source=sqlite3.connect(Path(sys.argv[1]).as_uri()+'?mode=ro', uri=True); target=sqlite3.connect(sys.argv[2]); source.backup(target); target.close(); source.close()" $original $reviewDb

if ($LASTEXITCODE -ne 0) { throw 'SQLite backup failed' }

Write-Output $reviewDb

.\.venv\Scripts\python.exe -c "import os, uvicorn; from pathlib import Path; from app.database import create_database_engine; from app.main import create_app; uvicorn.run(create_app(create_database_engine(Path(os.environ['AEROGUIDE_REVIEW_DB'])), allow_insecure_auth_cookie=True), host='127.0.0.1', port=8014)"

#:SPLIT
# ---------- FRONTEND ----------
$ErrorActionPreference = 'Stop'
Set-Location "C:\Users\ayush\Videos\AeroGuide\frontend"

$listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 5173)
try { $listener.Start() } finally { $listener.Stop() }

Write-Host 'Waiting for backend...'
$ready = $false
foreach ($i in 1..60) {
    try {
        Invoke-RestMethod -Uri 'http://127.0.0.1:8014/api/health' -TimeoutSec 2
        $ready = $true
        break
    } catch { Start-Sleep -Seconds 1 }
}
if (-not $ready) { throw 'Backend did not start. Check the Backend window.' }

$airports = Invoke-RestMethod -Uri 'http://127.0.0.1:8014/api/airports'
$airports.iata_code

$env:VITE_API_BASE_URL = 'http://127.0.0.1:8014'

npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort --open
