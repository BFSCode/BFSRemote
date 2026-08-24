param(
    [string]$Rid = "win-x64"
)

$ErrorActionPreference = "Stop"

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$installerPath = Join-Path $repoRoot "host\scripts\install-windows-startup.ps1"

& $installerPath -Rid $Rid