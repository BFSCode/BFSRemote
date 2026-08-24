# BFSRemote Installer Windows

Projeto do instalador Windows em arquivo unico `.exe`.

Durante o build, o script `output/build-installers.sh` gera `output/.build/windows-payload.zip` com os publishes de `dist/agent/win-x64` e `dist/tray/win-x64`.

Esse zip e embutido como recurso no executavel final `BFSRemote-win-x64-installer.exe`.