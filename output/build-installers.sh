#!/usr/bin/env bash

set -euo pipefail

script_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
repo_root=$(cd "$script_dir/.." && pwd)
output_dir="$repo_root/output"
build_dir="$output_dir/.build"

mac_rid="${MAC_RID:-osx-arm64}"
win_rid="${WIN_RID:-win-x64}"

agent_project="$repo_root/host/BFSRemote.Host.csproj"
windows_tray_project="$repo_root/host/tray/tray/BFSRemote.Tray.Windows/BFSRemote.Tray.Windows.csproj"
mac_tray_source="$repo_root/host/tray/BFSRemote.MenuBar.swift"
windows_installer_project="$output_dir/tools/BFSRemote.Installer.Windows/BFSRemote.Installer.Windows.csproj"
mac_installer_template="$output_dir/templates/install-macos-from-dmg.sh"

mac_agent_dist="$repo_root/dist/agent/$mac_rid"
mac_tray_dist="$repo_root/dist/tray/$mac_rid"
win_agent_dist="$repo_root/dist/agent/$win_rid"
win_tray_dist="$repo_root/dist/tray/$win_rid"

windows_payload_dir="$build_dir/windows-payload"
windows_payload_zip="$build_dir/windows-payload.zip"
windows_installer_publish_dir="$build_dir/windows-installer"
windows_installer_output="$output_dir/BFSRemote-$win_rid-installer.exe"

dmg_stage_dir="$build_dir/dmg-root"
mac_dmg_output="$output_dir/BFSRemote-$mac_rid.dmg"

require_command() {
  local command_name="$1"

  if ! command -v "$command_name" >/dev/null 2>&1; then
    echo "Comando obrigatorio nao encontrado: $command_name" >&2
    exit 1
  fi
}

publish_agent() {
  local rid="$1"
  local destination="$2"

  mkdir -p "$destination"

  dotnet publish "$agent_project" \
    -c Release \
    -r "$rid" \
    --self-contained true \
    -p:PublishSingleFile=true \
    -o "$destination"
}

publish_windows_tray() {
  mkdir -p "$win_tray_dist"

  dotnet publish "$windows_tray_project" \
    -c Release \
    -r "$win_rid" \
    --self-contained true \
    -p:PublishSingleFile=true \
    -o "$win_tray_dist"
}

build_mac_tray() {
  mkdir -p "$mac_tray_dist"

  swiftc "$mac_tray_source" -framework AppKit -o "$mac_tray_dist/BFSRemote.MenuBar"
}

stage_windows_payload() {
  rm -rf "$windows_payload_dir"
  rm -f "$windows_payload_zip"

  mkdir -p "$windows_payload_dir/agent" "$windows_payload_dir/tray"

  cp -R "$win_agent_dist/." "$windows_payload_dir/agent/"
  cp -R "$win_tray_dist/." "$windows_payload_dir/tray/"

  (
    cd "$windows_payload_dir"
    zip -qry "$windows_payload_zip" agent tray
  )
}

build_windows_installer() {
  rm -rf "$windows_installer_publish_dir"
  rm -f "$windows_installer_output"

  dotnet publish "$windows_installer_project" \
    -c Release \
    -r "$win_rid" \
    --self-contained true \
    -p:PublishSingleFile=true \
    -o "$windows_installer_publish_dir"

  cp "$windows_installer_publish_dir/BFSRemote.Installer.Windows.exe" "$windows_installer_output"
}

stage_mac_dmg() {
  rm -rf "$dmg_stage_dir"
  mkdir -p "$dmg_stage_dir"

  cp "$mac_installer_template" "$dmg_stage_dir/Install BFSRemote.command"
  cp "$mac_agent_dist/BFSRemote.Host" "$dmg_stage_dir/BFSRemote.Host"
  cp "$mac_tray_dist/BFSRemote.MenuBar" "$dmg_stage_dir/BFSRemote.MenuBar"

  if [[ -f "$mac_agent_dist/appsettings.json" ]]; then
    cp "$mac_agent_dist/appsettings.json" "$dmg_stage_dir/appsettings.json"
  fi

  if [[ -f "$mac_agent_dist/appsettings.Development.json" ]]; then
    cp "$mac_agent_dist/appsettings.Development.json" "$dmg_stage_dir/appsettings.Development.json"
  fi

  cat > "$dmg_stage_dir/README.txt" <<EOF
BFSRemote para macOS

1. Abra o arquivo Install BFSRemote.command.
2. Se o macOS bloquear a primeira execucao, use botao direito > Abrir.
3. Depois da instalacao, adicione o executavel BFSRemote.Host nas permissoes de Acessibilidade.

Arquivos incluidos neste DMG:
- BFSRemote.Host
- BFSRemote.MenuBar
- appsettings.json
- Install BFSRemote.command
EOF

  chmod +x \
    "$dmg_stage_dir/Install BFSRemote.command" \
    "$dmg_stage_dir/BFSRemote.Host" \
    "$dmg_stage_dir/BFSRemote.MenuBar"
}

build_mac_dmg() {
  rm -f "$mac_dmg_output"

  hdiutil create \
    -quiet \
    -volname "BFSRemote" \
    -srcfolder "$dmg_stage_dir" \
    -ov \
    -format UDZO \
    "$mac_dmg_output"
}

main() {
  require_command dotnet
  require_command hdiutil
  require_command swiftc
  require_command zip

  mkdir -p "$build_dir"

  publish_agent "$mac_rid" "$mac_agent_dist"
  build_mac_tray

  publish_agent "$win_rid" "$win_agent_dist"
  publish_windows_tray
  stage_windows_payload
  build_windows_installer

  stage_mac_dmg
  build_mac_dmg

  echo "Gerado: $windows_installer_output"
  echo "Gerado: $mac_dmg_output"
}

main "$@"