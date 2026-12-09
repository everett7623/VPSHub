param(
  [string]$Version = "0.2.0-beta.1",
  [string]$Out = "bin\vpshub.exe"
)
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

Write-Host "== Building frontend (web/) =="
Push-Location (Join-Path $Root "web")
npm run lint
npm run build
Pop-Location

Write-Host "== Building Go binary (version=$Version) =="
$OutDir = Split-Path -Parent (Join-Path $Root $Out)
if (-not (Test-Path $OutDir)) { New-Item -ItemType Directory -Path $OutDir | Out-Null }
$env:CGO_ENABLED = "0"
go build -trimpath -ldflags="-s -w -X main.version=$Version" -o $Out ./cmd/vpshub

Write-Host "Built: $Out (version=$Version)"
