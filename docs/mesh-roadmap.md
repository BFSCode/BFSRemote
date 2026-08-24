# BFSRemote Mesh Roadmap

Objetivo: transformar o BFSRemote em uma malha local onde Android, Windows e macOS podem controlar uns aos outros, compartilhar clipboard e receber atualizacoes sem reinstalacao manual.

## Fase 1 - Base confiavel

- Versionar o projeto e ignorar artefatos gerados.
- Manter o Host atual como motor nativo de input.
- Manter o app Android em React Native/Expo.
- Padronizar scripts para publicar e atualizar Hosts remotos.

Entregue inicialmente:

- `host/scripts/push-windows-host-update.sh`
- Host macOS empacotado como `BFSRemote Host.app` para permissoes de Acessibilidade.
- Gestos de 3 dedos no Android para desktops e Mission Control.
- Montagem automatica SMB de `Downloads` e `BFSCode`.

## Fase 2 - Protocolo v2

Criar um protocolo unico de mensagens para dispositivos:

- `device.hello`
- `device.status`
- `input.mouse.move`
- `input.mouse.click`
- `input.keyboard.key`
- `input.keyboard.text`
- `clipboard.changed`
- `file.transfer.request`
- `host.update.request`

Cada dispositivo deve expor capacidades:

- `canControl`
- `canBeControlled`
- `clipboardText`
- `clipboardImage`
- `fileTransfer`
- `screenPreview`
- `hostUpdate`

## Fase 3 - Selecao de alvo

No Android e no desktop:

- Listar dispositivos pareados.
- Mostrar online/offline.
- Permitir escolher o alvo atual.
- Enviar todos os comandos de input para o alvo selecionado.

## Fase 4 - Desktop controlando desktop

Implementar modo Mac -> Windows e Windows -> Mac:

- Captura global de mouse/teclado no controlador.
- Injeção de input no alvo.
- Atalho de emergencia para sair do modo remoto.
- Opcional: trocar de maquina pela borda da tela, estilo Barrier/Synergy.

## Fase 5 - Clipboard universal

Comecar com texto:

- Watcher local por plataforma.
- Evento com `originDeviceId`.
- Hash do conteudo para evitar loops.
- Pausar sincronizacao em modo privado.

Depois:

- Imagens.
- Arquivos.
- Historico.

## Fase 6 - Shell desktop atualizavel

Criar shell desktop em Electron para Mac/Windows/Linux:

- Tray/menu.
- Tela de dispositivos.
- Configuracao.
- Logs.
- Atualizacao automatica.

O Host nativo continua existindo como helper, porque input e permissoes sao especificos de cada sistema operacional.

## Fase 7 - Updates

- Android: Expo OTA.
- Mac/Windows dev: update remoto via `/api/host/update`.
- Mac/Windows produto: auto-update do shell Electron.
- Validar versao, plataforma, hash e rollback.
