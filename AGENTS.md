# AGENTS.md — Instruções para Agentes de IA e Desenvolvedores

Este documento descreve a arquitetura, padrões de projeto, fluxo de execução e procedimentos de desenvolvimento do **BFS Remote**. Qualquer agente de IA ou desenvolvedor trabalhando neste repositório em uma nova máquina (macOS, Windows ou Linux) deve seguir as diretrizes abaixo.

---

## 1. Visão Geral e Estrutura do Repositório

O BFS Remote é uma solução unificada de controle remoto, automação e transferência de arquivos local entre **Android**, **macOS** e **Windows** (com suporte conceitual a iOS e Linux).

```
.
├── host/                     # Backend Kestrel em C# (.NET 10)
│   ├── Audio/                # Controladores de volume (Mac: AppleScript, Win: CoreAudio)
│   ├── Input/                # Controladores de input (Mac: CoreGraphics, Win: SendInput)
│   ├── tray/                 # UI nativa de pareamento (Mac: Swift MenuBar, Win: WinForms Tray)
│   ├── scripts/              # Scripts de inicialização automática no sistema
│   ├── AgentConfig.cs        # Configurações salvas em disco (Token, Porta, UploadDir)
│   ├── ConnectionQr.cs       # Geração de QR Code e candidatos de IP LAN
│   ├── Program.cs            # API HTTP minimal REST (endpoints de controle e arquivos)
│   └── BFSRemote.Host.csproj # Projeto principal do Host
├── mobile/                   # Aplicativo React Native (Expo SDK 54, React 19, TypeScript)
│   ├── assets/               # Ícones adaptativos e splash screen
│   ├── src/
│   │   ├── components/       # Componentes reutilizáveis (KeyboardPanel, etc.)
│   │   ├── navigation/       # Navegação em abas (MainTabs)
│   │   ├── screens/          # Telas: ConnectScreen, TrackpadScreen, ControlsScreen, FilesScreen, SettingsScreen
│   │   ├── api.ts            # Cliente HTTP tipado com header X-Auth-Token
│   │   ├── ConnectionContext.tsx # Contexto de conexão, histórico de dispositivos e reconexão
│   │   ├── discovery.ts      # Descoberta automática de hosts na sub-rede local
│   │   ├── upload.ts         # Upload, download e relay de arquivos entre máquinas
│   │   └── types.ts          # Definições de tipos TypeScript compartilhados
│   ├── app.config.ts         # Configuração dinâmica do Expo e plugins nativos
│   └── eas.json              # Perfis de build e canais de atualização OTA (preview, production)
├── docs/                     # Documentação de arquitetura e roadmap da malha (mesh)
├── README.md                 # Documentação principal para usuários e desenvolvedores
└── .gitignore                # Regras de exclusão estrita de binários, builds e segredos
```

---

## 2. Padrões de Arquitetura e Comunicação

### 2.1 Autenticação e Segurança
- Toda requisição HTTP autenticada deve incluir o cabeçalho `X-Auth-Token: <token>`.
- As únicas rotas não autenticadas são `/api/discover` e `/api/qr.png`.
- **Prevenção de Path Traversal:** Ao manipular arquivos em `/api/files/*`, use sempre `Path.GetFileName()` e valide se `Path.GetFullPath(destino).StartsWith(Path.GetFullPath(uploadDir))`.

### 2.2 Hub Unificado de Arquivos (Cross-Device)
- O Host expõe:
  - `GET /api/files/list`: lista arquivos na pasta configurada (`uploadDir`).
  - `GET /api/files/download?name=<fileName>`: download com suporte a stream e range requests.
  - `POST /api/files/upload`: upload multipart com campo `file`.
  - `DELETE /api/files/delete?name=<fileName>`: exclusão segura de arquivos da pasta de upload.
- O Mobile orquestra as transferências:
  - **Celular ➔ Host:** Upload direto via multipart.
  - **Host ➔ Celular:** Download via `LegacyFileSystem.createDownloadResumable`.
  - **Host A ➔ Host B (Relay):** O celular baixa o arquivo em cache temporário do Host A e envia para o Host B com barra de progresso unificada.

---

## 3. Como Executar e Desenvolver

### 3.1 No macOS
**Pré-requisitos:** .NET 10 SDK, Xcode Command Line Tools.

```bash
# Rodar o host diretamente em desenvolvimento:
cd host
dotnet run -c Release

# Ou compilar e instalar como serviço de inicialização (LaunchAgent) com menu bar:
./host/scripts/install-macos-launchagent.sh
```

> **Atenção sobre Acessibilidade no macOS:**  
> O macOS exige permissão de Acessibilidade para o executável `BFSRemote.Host` simular cliques e teclado. Caso o cursor não se mova, abra *Ajustes do Sistema > Privacidade e Segurança > Acessibilidade* e arraste o executável `dist/agent/osx-arm64/BFSRemote.Host` para a lista.

### 3.2 No Windows
**Pré-requisitos:** .NET 10 SDK, Windows 10/11.

```powershell
# Rodar o host diretamente:
cd host
dotnet run -c Release

# Ou configurar inicialização automática no Startup do Windows:
powershell -ExecutionPolicy Bypass -File .\host\scripts\install-windows-startup.ps1
```

> **Atenção sobre Firewall no Windows:**  
> Na primeira execução, o Windows Firewall exibirá um aviso. Permita o acesso em **Redes Privadas** para que o celular consiga alcançar a porta `8787`.

### 3.3 No Mobile (React Native / Expo)
**Pré-requisitos:** Node.js 20+, npm.

```bash
cd mobile
npm install

# Iniciar o servidor Expo de desenvolvimento:
npm start

# Verificar tipagem TypeScript antes de commits:
npx tsc --noEmit

# Publicar atualização OTA para o aplicativo instalado:
npm run update_preview
```

---

## 4. Regras Estritas para Agentes

1. **Nunca versionar artefatos gerados ou binários:** Pastas como `bin/`, `obj/`, `dist/`, `.build/`, arquivos `.exe`, `.dmg`, `.zip`, `.app/`, `.apk`, `.aab` **nunca** devem ser adicionadas ao Git.
2. **Nunca versionar chaves ou segredos:** Arquivos `.env*`, `*.jks`, `*.keystore`, `*.p8`, `*.p12`, `*.key`, `*.pem` são estritamente ignorados no `.gitignore`.
3. **Preservar integridade de documentação e comentários:** Não remova comentários explicativos existentes ao realizar refatorações.
4. **Verificação de Tipos Obrigatória:** Qualquer alteração no mobile deve ser validada com `npx tsc --noEmit` antes de ser considerada concluída.
