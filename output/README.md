# Output

Entradas manuais nesta pasta:

- `./install-macos-launchagent.sh`
- `./install-windows-startup.ps1`

Esses arquivos continuam delegando para os instaladores do repositório em `agent/scripts/`.

Empacotamento distribuível:

- `./build-installers.sh`

Esse script gera dois artefatos finais nesta mesma pasta:

- `BFSRemote-win-x64-installer.exe`
- `BFSRemote-osx-arm64.dmg`

O `.exe` é um instalador Windows em arquivo único, com os publishes do agente e do tray embutidos.

O `.dmg` inclui os binários do macOS e o script `Install BFSRemote.command`, que instala o agente e o menu bar sem depender do código-fonte do repositório.