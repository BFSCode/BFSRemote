#!/usr/bin/env bash

set -euo pipefail

script_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
install_root="$HOME/Applications/BFSRemote"
agent_install_dir="$install_root/agent"
tray_install_dir="$install_root/tray"
agent_executable_path="$agent_install_dir/BFSRemote.Host"
agent_app_path="$agent_install_dir/BFSRemote Host.app"
agent_app_executable_path="$agent_app_path/Contents/MacOS/BFSRemote.Host"
tray_executable_path="$tray_install_dir/BFSRemote.MenuBar"
tray_app_path="$tray_install_dir/BFSRemote MenuBar.app"
tray_app_executable_path="$tray_app_path/Contents/MacOS/BFSRemote.MenuBar"
launch_agent_path="$HOME/Library/LaunchAgents/com.bfsremote.agent.plist"
tray_launch_agent_path="$HOME/Library/LaunchAgents/com.bfsremote.menubar.plist"
log_dir="$HOME/Library/Logs/BFSRemoteAgent"
tray_log_dir="$HOME/Library/Logs/BFSRemoteTray"

mkdir -p \
  "$agent_install_dir" \
  "$tray_install_dir" \
  "$log_dir" \
  "$tray_log_dir" \
  "$(dirname "$launch_agent_path")"

cp "$script_dir/BFSRemote.Host" "$agent_executable_path"
cp "$script_dir/BFSRemote.MenuBar" "$tray_executable_path"
mkdir -p "$agent_app_path/Contents/MacOS"
cp "$script_dir/BFSRemote.Host" "$agent_app_executable_path"
mkdir -p "$tray_app_path/Contents/MacOS"
cp "$script_dir/BFSRemote.MenuBar" "$tray_app_executable_path"

if [[ -f "$script_dir/appsettings.json" ]]; then
  cp "$script_dir/appsettings.json" "$agent_install_dir/appsettings.json"
fi

if [[ -f "$script_dir/appsettings.Development.json" ]]; then
  cp "$script_dir/appsettings.Development.json" "$agent_install_dir/appsettings.Development.json"
fi

chmod +x "$agent_executable_path" "$agent_app_executable_path" "$tray_executable_path" "$tray_app_executable_path"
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
xattr -dr com.apple.quarantine "$install_root" >/dev/null 2>&1 || true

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
  <string>$agent_install_dir</string>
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
  <string>$tray_install_dir</string>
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

echo "BFSRemote instalado em: $install_root"
echo "LaunchAgent do agente: $launch_agent_path"
echo "LaunchAgent do menu bar: $tray_launch_agent_path"
echo "Adicione $agent_app_path nas permissoes de Acessibilidade do macOS"
echo "Adicione $tray_app_path em Acessibilidade e Monitoramento de Entrada do macOS"
