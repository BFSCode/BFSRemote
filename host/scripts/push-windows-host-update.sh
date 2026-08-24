#!/usr/bin/env bash

set -euo pipefail

usage() {
  cat <<'USAGE'
Uso:
  push-windows-host-update.sh <host-ou-ip-do-windows> <token> [porta]

Exemplo:
  ./host/scripts/push-windows-host-update.sh 192.168.18.26 dc1a951ebb5a4724985e8bda112c8257

O script publica o Host para win-x64, cria um zip e envia para:
  http://<host>:<porta>/api/host/update
USAGE
}

if [[ "${1:-}" == "-h" || "${1:-}" == "--help" ]]; then
  usage
  exit 0
fi

if [[ $# -lt 2 || $# -gt 3 ]]; then
  usage >&2
  exit 2
fi

target_host="$1"
target_token="$2"
target_port="${3:-8787}"

script_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
repo_root=$(cd "$script_dir/../.." && pwd)
project_path="$repo_root/host/BFSRemote.Host.csproj"
publish_dir="$repo_root/dist/agent/win-x64"
build_dir="$repo_root/output/.build/remote-update"
zip_path="$build_dir/BFSRemote.Host-win-x64.zip"
base_url="http://$target_host:$target_port"

require_command() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "Comando obrigatorio nao encontrado: $1" >&2
    exit 1
  fi
}

require_command dotnet
require_command curl
require_command zip

echo "[BFS Update] Verificando Host remoto em $base_url..."
curl -fsS \
  --connect-timeout 3 \
  --max-time 8 \
  -H "X-Auth-Token: $target_token" \
  "$base_url/api/info" >/dev/null

echo "[BFS Update] Publicando Host para Windows x64..."
dotnet publish "$project_path" \
  -c Release \
  -r win-x64 \
  --self-contained true \
  -p:PublishSingleFile=true \
  -o "$publish_dir"

mkdir -p "$build_dir"
rm -f "$zip_path"

echo "[BFS Update] Criando pacote $zip_path..."
(
  cd "$publish_dir"
  zip -qr "$zip_path" .
)

echo "[BFS Update] Enviando pacote para o Windows..."
curl -fsS \
  --connect-timeout 5 \
  --max-time 120 \
  -H "X-Auth-Token: $target_token" \
  -F "file=@$zip_path;type=application/zip" \
  "$base_url/api/host/update"
echo

echo "[BFS Update] Aguardando Host remoto reiniciar..."
deadline=$((SECONDS + 90))
went_down=0
while (( SECONDS < deadline )); do
  if curl -fsS \
    --connect-timeout 2 \
    --max-time 4 \
    -H "X-Auth-Token: $target_token" \
    "$base_url/api/info" >/dev/null 2>&1; then
    if [[ "$went_down" == "1" ]]; then
      echo "[BFS Update] Host remoto voltou online."
      exit 0
    fi
  else
    went_down=1
  fi

  sleep 2
done

if [[ "$went_down" == "0" ]]; then
  echo "[BFS Update] O Host remoto continuou respondendo; talvez o restart tenha sido rapido demais para observar." >&2
  exit 0
fi

echo "[BFS Update] O Host remoto nao voltou dentro do tempo esperado." >&2
exit 1
