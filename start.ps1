param(
    [switch]$ResetDb
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$PyDir = Join-Path $RootDir "ml-service-python"
$JavaDir = Join-Path $RootDir "backend-java"
$FeDir = Join-Path $RootDir "frontend"

$env:TARIKH0_RULES_PATH = Join-Path $RootDir "config\rules\odisha_rules_v2026_12.yaml"

if ($ResetDb -or ($args -contains "--reset-db")) {
    Write-Output "[i] Resetting SQLite database..."
    Remove-Item -Path (Join-Path $JavaDir "data\tarikh0.db*") -Force -ErrorAction SilentlyContinue
}

$PyUvicorn = Join-Path $PyDir ".venv\Scripts\uvicorn.exe"
if (-not (Test-Path $PyUvicorn)) {
    throw "[!] Missing $PyUvicorn. Create venv and install ml-service-python\requirements.txt first."
}

$MvnCmd = $null
$MvnOnPath = Get-Command mvn -ErrorAction SilentlyContinue
if ($MvnOnPath) {
    $MvnCmd = $MvnOnPath.Source
} else {
    $WrapperRoot = Join-Path $env:USERPROFILE ".m2\wrapper\dists"
    if (Test-Path $WrapperRoot) {
        $FoundMvn = Get-ChildItem $WrapperRoot -Recurse -Filter "mvn.cmd" -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($FoundMvn) {
            $MvnCmd = $FoundMvn.FullName
        }
    }
}
if (-not $MvnCmd) {
    throw "[!] Maven (mvn / mvn.cmd) not found on PATH or in .m2 wrapper cache."
}

$mlProc = $null
$beProc = $null
$feProc = $null

try {
    Write-Output "[i] Starting Tarikh0 FastAPI sidecar (:8000)..."
    $mlProc = Start-Process -FilePath $PyUvicorn -ArgumentList "app.main:app","--host","127.0.0.1","--port","8000" -WorkingDirectory $PyDir -PassThru

    Write-Output "[i] Starting Tarikh0 Spring Boot gateway (:8080)..."
    $beProc = Start-Process -FilePath $MvnCmd -ArgumentList "spring-boot:run" -WorkingDirectory $JavaDir -PassThru

    Write-Output "[i] Starting Tarikh0 React PWA (:5173)..."
    $feProc = Start-Process -FilePath "npm.cmd" -ArgumentList "run","dev","--","--port","5173" -WorkingDirectory $FeDir -PassThru

    Write-Output "[OK] Processes launched (ML=$($mlProc.Id), Backend=$($beProc.Id), Frontend=$($feProc.Id)). Press Ctrl+C to stop."
    Wait-Process -Id $mlProc.Id, $beProc.Id, $feProc.Id
}
finally {
    foreach ($p in @($feProc, $beProc, $mlProc)) {
        if ($p -and (-not $p.HasExited)) {
            Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
        }
    }
}
