#!/usr/bin/env bash

set -euo pipefail

script_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
repo_root=$(cd "$script_dir/../.." && pwd)
project_path="$repo_root/host/BFSRemote.Host.csproj"

if [[ $# -gt 0 ]]; then
  rid="$1"
else
  case "$(uname -m)" in
    arm64) rid="osx-arm64" ;;
    x86_64) rid="osx-x64" ;;
    *)
      echo "Arquitetura do macOS não suportada automaticamente." >&2
      echo "Use: $0 osx-arm64 ou $0 osx-x64" >&2
      exit 1
      ;;
  esac
fi

publish_dir="$repo_root/dist/agent/$rid"
executable_path="$publish_dir/BFSRemote.Host"
agent_app_path="$publish_dir/BFSRemote Host.app"
agent_app_executable_path="$agent_app_path/Contents/MacOS/BFSRemote.Host"
launch_agent_path="$HOME/Library/LaunchAgents/com.bfsremote.agent.plist"
tray_source_path="$repo_root/host/tray/BFSRemote.MenuBar.swift"
tray_publish_dir="$repo_root/dist/tray/$rid"
tray_executable_path="$tray_publish_dir/BFSRemote.MenuBar"
tray_app_path="$tray_publish_dir/BFSRemote MenuBar.app"
tray_app_executable_path="$tray_app_path/Contents/MacOS/BFSRemote.MenuBar"
tray_launch_agent_path="$HOME/Library/LaunchAgents/com.bfsremote.menubar.plist"
log_dir="$HOME/Library/Logs/BFSRemoteAgent"
tray_log_dir="$HOME/Library/Logs/BFSRemoteTray"
legacy_shortcut_path="$HOME/Desktop/BFS Remote Dashboard.webloc"
codesign_identity="${BFSREMOTE_CODESIGN_IDENTITY:--}"

mkdir -p "$publish_dir" "$tray_publish_dir" "$log_dir" "$tray_log_dir" "$(dirname "$launch_agent_path")"
rm -f "$legacy_shortcut_path"

dotnet publish "$project_path" \
  -c Release \
  -r "$rid" \
  --self-contained true \
  -p:PublishSingleFile=true \
  -o "$publish_dir"

mkdir -p "$agent_app_path/Contents/MacOS"
cp "$executable_path" "$agent_app_executable_path"
chmod +x "$agent_app_executable_path"
cat > "$agent_app_path/Contents/Info.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>en</string>
  <key>CFBundleExecutable</key>
  <string>BFSRemote.Host</string>
  <key>CFBundleIdentifier</key>
  <string>com.bfsremote.host</string>
  <key>CFBundleName</key>
  <string>BFSRemote Host</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>1.0.0</string>
  <key>CFBundleVersion</key>
  <string>1</string>
  <key>LSBackgroundOnly</key>
  <true/>
</dict>
</plist>
EOF
codesign --force --deep --sign "$codesign_identity" "$agent_app_path" >/dev/null 2>&1 || true

swiftc "$tray_source_path" -framework AppKit -framework ApplicationServices -o "$tray_executable_path"
mkdir -p "$tray_app_path/Contents/MacOS"
cp "$tray_executable_path" "$tray_app_executable_path"
chmod +x "$tray_app_executable_path"
cat > "$tray_app_path/Contents/Info.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>en</string>
  <key>CFBundleExecutable</key>
  <string>BFSRemote.MenuBar</string>
  <key>CFBundleIdentifier</key>
  <string>com.bfsremote.menubar</string>
  <key>CFBundleName</key>
  <string>BFSRemote MenuBar</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>1.0.0</string>
  <key>CFBundleVersion</key>
  <string>1</string>
  <key>LSUIElement</key>
  <true/>
</dict>
</plist>
EOF
codesign --force --deep --sign "$codesign_identity" "$tray_app_path" >/dev/null 2>&1 || true

cat > "$launch_agent_path" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>com.bfsremote.agent</string>
  <key>ProgramArguments</key>
  <array>
    <string>$agent_app_executable_path</string>
  </array>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>WorkingDirectory</key>
  <string>$publish_dir</string>
  <key>StandardOutPath</key>
  <string>$log_dir/stdout.log</string>
  <key>StandardErrorPath</key>
  <string>$log_dir/stderr.log</string>
</dict>
</plist>
EOF

launchctl bootout "gui/$(id -u)" "$launch_agent_path" >/dev/null 2>&1 || true
launchctl bootstrap "gui/$(id -u)" "$launch_agent_path"
launchctl kickstart -k "gui/$(id -u)/com.bfsremote.agent"

cat > "$tray_launch_agent_path" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>com.bfsremote.menubar</string>
  <key>ProgramArguments</key>
  <array>
    <string>$tray_app_executable_path</string>
  </array>
  <key>RunAtLoad</key>
  <true/>
  <key>WorkingDirectory</key>
  <string>$tray_publish_dir</string>
  <key>StandardOutPath</key>
  <string>$tray_log_dir/stdout.log</string>
  <key>StandardErrorPath</key>
  <string>$tray_log_dir/stderr.log</string>
</dict>
</plist>
EOF

launchctl bootout "gui/$(id -u)" "$tray_launch_agent_path" >/dev/null 2>&1 || true
launchctl bootstrap "gui/$(id -u)" "$tray_launch_agent_path"
launchctl kickstart -k "gui/$(id -u)/com.bfsremote.menubar"

echo "Executável gerado em: $executable_path"
echo "Aplicativo do agente gerado em: $agent_app_path"
echo "Inicialização automática instalada em: $launch_agent_path"
echo "Menu bar instalado em: $tray_launch_agent_path"
echo "Aplicativo do menu bar gerado em: $tray_app_path"
echo "Logs: $log_dir"
echo "Logs do menu bar: $tray_log_dir"
echo "Pareamento nativo: use o item BFS na barra de menus do macOS"
