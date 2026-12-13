# Point this repo at versioned hooks under .githooks/
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
git config core.hooksPath .githooks
Write-Host "Git hooks path set to .githooks (run once per clone)."