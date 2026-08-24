param(
    [string]$Rid = "win-x64"
)

$ErrorActionPreference = "Stop"

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$projectPath = Join-Path $repoRoot "host\BFSRemote.Host.csproj"
$publishDir = Join-Path $repoRoot "dist\agent\$Rid"
$exePath = Join-Path $publishDir "BFSRemote.Host.exe"
$trayProjectPath = Join-Path $repoRoot "host\tray\tray\BFSRemote.Tray.Windows\BFSRemote.Tray.Windows.csproj"
$trayPublishDir = Join-Path $repoRoot "dist\tray\$Rid"
$trayExePath = Join-Path $trayPublishDir "BFSRemote.Tray.Windows.exe"
$runKeyPath = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run"
$desktopPath = [Environment]::GetFolderPath("DesktopDirectory")
$desktopShortcutPath = Join-Path $desktopPath "BFS Remote.lnk"
$legacyDesktopShortcutPath = Join-Path $desktopPath "BFS Remote Dashboard.url"
$programsPath = [Environment]::GetFolderPath("Programs")
$startMenuDir = Join-Path $programsPath "BFS Remote"
$startMenuShortcutPath = Join-Path $startMenuDir "BFS Remote.lnk"
$legacyStartMenuShortcutPath = Join-Path $startMenuDir "BFS Remote Dashboard.url"

New-Item -ItemType Directory -Force -Path $publishDir | Out-Null
New-Item -ItemType Directory -Force -Path $trayPublishDir | Out-Null
New-Item -ItemType Directory -Force -Path $startMenuDir | Out-Null
Remove-Item -Path $legacyDesktopShortcutPath -Force -ErrorAction SilentlyContinue
Remove-Item -Path $legacyStartMenuShortcutPath -Force -ErrorAction SilentlyContinue

dotnet publish $projectPath `
    -c Release `
    -r $Rid `
    --self-contained true `
    -p:PublishSingleFile=true `
    -o $publishDir

dotnet publish $trayProjectPath `
    -c Release `
    -r $Rid `
    --self-contained true `
    -p:PublishSingleFile=true `
    -o $trayPublishDir

New-Item -Path $runKeyPath -Force | Out-Null
Set-ItemProperty -Path $runKeyPath -Name "BFSRemoteTray" -Value ('"{0}"' -f $trayExePath)
Remove-ItemProperty -Path $runKeyPath -Name "BFSRemoteAgent" -Force -ErrorAction SilentlyContinue

$existing = Get-Process -Name "BFSRemote.Host" -ErrorAction SilentlyContinue
if ($existing) {
    $existing | Stop-Process -Force
}

$existingTray = Get-Process -Name "BFSRemote.Tray.Windows" -ErrorAction SilentlyContinue
if ($existingTray) {
    $existingTray | Stop-Process -Force
}

Start-Process -FilePath $trayExePath -WorkingDirectory $trayPublishDir

$shell = New-Object -ComObject WScript.Shell
$desktopShortcut = $shell.CreateShortcut($desktopShortcutPath)
$desktopShortcut.TargetPath = $trayExePath
$desktopShortcut.WorkingDirectory = $trayPublishDir
$desktopShortcut.IconLocation = "$trayExePath,0"
$desktopShortcut.Save()

$startMenuShortcut = $shell.CreateShortcut($startMenuShortcutPath)
$startMenuShortcut.TargetPath = $trayExePath
$startMenuShortcut.WorkingDirectory = $trayPublishDir
$startMenuShortcut.IconLocation = "$trayExePath,0"
$startMenuShortcut.Save()

Write-Host "Executável gerado em: $exePath"
Write-Host "Tray icon gerado em: $trayExePath"
Write-Host "Inicialização automática registrada em: $runKeyPath"
Write-Host "O tray inicia o agente em segundo plano, sem depender do terminal aberto"
Write-Host "Pareamento nativo: use o icone do BFS Remote na area de notificacoes"
Write-Host "Atalho criado em: $desktopShortcutPath"
Write-Host "Atalho criado no menu Iniciar em: $startMenuShortcutPath"
