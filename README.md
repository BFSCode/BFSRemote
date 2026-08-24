# BFS Remote

Controle remoto do seu **Mac** e do seu **Windows** a partir do celular.

O projeto tem duas partes:

- **`mobile/`** — aplicativo React Native (Expo + TypeScript) que roda no celular.
- **`host/`** — host em C# (.NET, cross-platform) que roda no Mac e no Windows e expõe uma API HTTP na rede local.

## Funcionalidades (Fase 1)

- **Mouse**: trackpad virtual com toque, toque duplo, segurar e arrastar, scroll com dois dedos e toque com dois dedos para clique direito (sem cliques esquerdos acidentais).
- **Teclado completo**: teclado real em tempo real — cada tecla pressionada é enviada na hora, sem precisar clicar em "Enviar". Inclui modificadores (Ctrl, Alt, Cmd/Win, Shift) e atalhos de copiar/colar/recortar/desfazer.
- **Gestos de 3 dedos**: arraste horizontal para trocar de área de trabalho e vertical para abrir Mission Control/App Expose no macOS.
- **Volume**: aumentar, diminuir, mutar e ler o nível atual.
- **Envio de arquivos**: escolher arquivos no celular e enviar para a máquina, com barra de progresso.
- **Pasta de destino configurável**: defina em cada máquina onde os arquivos serão salvos.
- **Descoberta na rede local**: escaneia a sub-rede procurando hosts ativos.
- **Pareamento por QR code**: o host mostra um QR no terminal e o app lê para preencher host, porta e token.
- **Atualização OTA do host**: envie um `.zip` com os novos binários via rede local pelo app — o host extrai e reinicia automaticamente.
- **Connection string**: copie e cole a string `bfsremote://...` no app (útil no emulador).
- **Atualização OTA manual do app**: o app pode verificar e aplicar a atualização do canal atual tanto na tela de seleção de dispositivo quanto na tela de ajustes.
- **Autenticação por token**: toda requisição exige o token do host.

> Streaming de tela e acesso fora da rede local ficam para fases seguintes.

---

## 1. Rodar o host (Mac / Windows)

Pré-requisito: **.NET 10 SDK**.

```bash
cd host
dotnet run -c Release
```

Na primeira execução o agente gera e imprime no console:

- **Token** (ex.: `dc1a951ebb5a4724985e8bda112c8257`)
- **Porta** (padrão `8787`)
- **Pasta de destino** (padrão `~/Downloads`)
- **QR code** com host, porta e token, pronto para o app escanear.
- **Hosts alternativos** no QR quando a máquina tem mais de um adaptador de rede ativo, reduzindo falhas de pareamento no Windows.
- **Connection string** no formato `bfsremote://<token>@<host>:<porta>`, para copiar e colar no app (ótimo para emulador). O agente também imprime as variantes de host para emulador Android (`10.0.2.2`) e simulador iOS (`127.0.0.1`).

O QR também fica disponível como imagem em `http://<ip>:<porta>/api/qr.png`.

Sem terminal aberto, use a interface nativa instalada com o agente:

- macOS: item `BFS` na barra de menus
- Windows: ícone do BFS Remote na área de notificação

Esses valores ficam salvos em:

- macOS: `~/Library/Application Support/BFSRemoteAgent/config.json`
- Windows: `%APPDATA%\BFSRemoteAgent\config.json`

### Permissões necessárias

- **macOS**: para mover o mouse e digitar, autorize o app em
  *Ajustes do Sistema → Privacidade e Segurança → Acessibilidade*.
  Adicione o app `BFSRemote Host.app` publicado à lista.
- **Windows**: nenhuma permissão extra para mouse/teclado/volume.
- **Windows / rede local**: ao primeiro uso na rede, permita o `BFSRemote.Agent.exe` no Firewall do Windows para redes privadas. Se essa permissão for negada, o app do celular tende a falhar com timeout ao conectar.

### Publicar um executável

```bash
# Mac (Apple Silicon)
dotnet publish host/BFSRemote.Host.csproj -c Release -r osx-arm64 --self-contained true -p:PublishSingleFile=true -o dist/agent/osx-arm64

# Mac (Intel)
dotnet publish host/BFSRemote.Host.csproj -c Release -r osx-x64 --self-contained true -p:PublishSingleFile=true -o dist/agent/osx-x64

# Windows x64
dotnet publish host/BFSRemote.Host.csproj -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true -o dist/agent/win-x64
```

Os executáveis ficam em `dist/agent/<runtime>/`.

### Iniciar automaticamente no macOS

Para um app que controla mouse, teclado e volume, o jeito correto no macOS é subir como **LaunchAgent** do usuário logado, não como daemon do sistema. Assim ele roda quando você entra na sessão gráfica e mantém acesso aos recursos da sessão.

```bash
chmod +x output/install-macos-launchagent.sh
./output/install-macos-launchagent.sh
```

Esse script:

- publica o executável em `dist/agent/osx-arm64` ou `dist/agent/osx-x64`
- compila o helper nativo do menu bar em `dist/tray/osx-arm64` ou `dist/tray/osx-x64`
- cria o arquivo `~/Library/LaunchAgents/com.bfsremote.agent.plist`
- cria o arquivo `~/Library/LaunchAgents/com.bfsremote.menubar.plist`
- registra o agente para iniciar automaticamente no login
- registra o helper de menu bar para iniciar automaticamente no login
- inicia a instância já instalada

Depois de instalar o LaunchAgent, adicione o app `BFSRemote Host.app` publicado nas permissões de **Acessibilidade** do macOS. Se antes você tinha liberado apenas o Terminal, mouse e teclado não vão funcionar quando o agente iniciar sozinho no login.

Logs do agente instalado:

- `~/Library/Logs/BFSRemoteAgent/stdout.log`
- `~/Library/Logs/BFSRemoteAgent/stderr.log`

Pareamento nativo no macOS:

- use o item `BFS` na barra de menus do macOS
- a janela nativa mostra QR code, token e connection string

### Iniciar automaticamente no Windows

No Windows, o modo mais prático é iniciar o agente quando o usuário faz login. Isso preserva o acesso à sessão gráfica, que é necessária para mouse e teclado.

Execute no PowerShell do Windows:

```powershell
Set-ExecutionPolicy -Scope Process Bypass
.\output\install-windows-startup.ps1
```

Esse script:

- publica o executável em `dist\agent\win-x64`
- publica o tray icon em `dist\tray\win-x64`
- grava a chave `HKCU\Software\Microsoft\Windows\CurrentVersion\Run\BFSRemoteTray`
- inicia o tray icon já instalado
- cria o atalho `%USERPROFILE%\Desktop\BFS Remote.lnk`
- cria o atalho `%APPDATA%\Microsoft\Windows\Start Menu\Programs\BFS Remote\BFS Remote.lnk`

No Windows, o tray passa a ser o ponto de entrada principal. Ele sobe o agente em segundo plano e mantém o app funcionando sem depender de um terminal aberto.

Pareamento nativo no Windows:

- use o ícone do BFS Remote na área de notificações
- ou abra o atalho `BFS Remote` na Área de Trabalho ou no menu Iniciar
- a janela nativa mostra QR code, token e connection string

### Atualizar o Host do Windows a partir do Mac

Quando o Windows já está com o BFSRemote Host rodando, o Mac pode gerar uma build nova para Windows e enviar pela rede local:

```bash
./host/scripts/push-windows-host-update.sh <ip-do-windows> <token-do-windows>
```

Exemplo:

```bash
./host/scripts/push-windows-host-update.sh 192.168.18.26 dc1a951ebb5a4724985e8bda112c8257
```

Esse script:

- valida se o Host remoto responde em `/api/info`
- publica `host/BFSRemote.Host.csproj` para `win-x64`
- cria `output/.build/remote-update/BFSRemote.Host-win-x64.zip`
- envia o pacote para `/api/host/update`
- espera o Host remoto reiniciar e voltar online

---

## 2. Rodar o app (celular)

Pré-requisito: **Node 20+** e o app **Expo Go** instalado no celular.

> O projeto usa **Expo SDK 54**, compatível com a versão do Expo Go disponível na Play Store / App Store.

### Variantes instaláveis lado a lado

O app agora está configurado com três variantes separadas, cada uma com identificador próprio para poder instalar todas no mesmo celular:

- **development**: `BFSRemote Dev`
- **preview**: `BFSRemote Preview`
- **production**: `BFSRemote`

Identificadores usados:

- iOS: `com.bfscode.bfsremote.dev`, `com.bfscode.bfsremote.preview`, `com.bfscode.bfsremote`
- Android: `com.bfscode.bfsremote.dev`, `com.bfscode.bfsremote.preview`, `com.bfscode.bfsremote`

Perfis EAS configurados em `mobile/eas.json`:

- `development`: development client, canal `development`
- `preview`: build interna, canal `preview`
- `production`: build de produção, canal `production`

```bash
cd mobile
npm install
npx expo start
```

Para gerar os projetos nativos locais da variante preview:

```bash
cd mobile
APP_VARIANT=preview npx expo prebuild --clean
```

Para gerar o APK local da variante preview com a mesma configuração do app instalado lado a lado:

```bash
cd mobile
ANDROID_HOME="$HOME/Library/Android/sdk" \
ANDROID_SDK_ROOT="$HOME/Library/Android/sdk" \
npm run build:android:preview:local
```

Esse script limpa o output local do Android e gera novamente o APK sem depender do `clean` nativo do Gradle, que pode falhar em projetos Expo/React Native com codegen.

O APK sai em `mobile/android/app/build/outputs/apk/release/app-release.apk`.

Para disparar a build de preview no EAS:

```bash
cd mobile
eas build --platform ios --profile preview
```

Leia o QR code com o Expo Go. O celular e a máquina precisam estar **na mesma rede Wi-Fi**.

Ao tocar em **QR code**, o app pede acesso à câmera. Se você negar essa permissão, abra os ajustes do app no celular e libere a câmera manualmente.

### Conectar

1. **Escolher dispositivo salvo**: se já existir pelo menos uma máquina pareada, a primeira tela do app passa a ser a lista de dispositivos salvos. Toque em **Controlar** no dispositivo desejado.
2. **Abrir os métodos de conexão**: na mesma tela existe o botão **Conectar outro dispositivo**, que leva para uma grade com quatro opções: **QR code**, **String**, **Input manual** e **Descobrir IP**.
3. **Navegação por tela**: ao tocar em um item da grade, o app abre a tela daquela opção; o formulário não fica mais aparecendo abaixo da grade.
4. **QR code (primeiro pareamento)**: toque em **QR code** e aponte para o QR mostrado no terminal ou na UI nativa do agente. Host, porta e token são preenchidos e a conexão é feita automaticamente.
5. **Reconexão após troca de IP**: se a máquina mudar de IP dentro da mesma sub-rede, o app tenta reencontrá-la automaticamente usando o token salvo.
6. **Nome amigável no celular**: em **Ajustes**, você pode dar um apelido para cada máquina salva, como `Mac do escritório` ou `PC da sala`.
7. **Connection string (ótimo para emulador)**: copie a string `bfsremote://...` do terminal do agente e cole no card **String** do app, depois toque em **Conectar pela string**.
8. **Input manual**: informe o **IP da máquina**, a **porta** (`8787`) e o **token** mostrado pelo agente.
9. **Descobrir IP**: informe a sub-rede (ex.: `192.168.0`) ou use a mesma faixa do IP já preenchido para localizar o agente; ao tocar em um resultado, o app abre o input manual já preenchido.
10. **Atualizar app manualmente**: em **Ajustes**, use o botão **Atualizar app agora** para forçar a verificação e aplicação do OTA do canal atual quando ele não entrar sozinho.

### Gestos do trackpad

- **Toque simples**: clique esquerdo
- **Toque duplo**: duplo clique
- **Segurar e arrastar**: arrastar com o botão esquerdo pressionado
- **Dois dedos arrastando**: scroll
- **Toque com dois dedos**: clique direito

#### Testando no emulador

O emulador não enxerga o IP da máquina como `localhost`. Use o host adequado na connection string:

- **Emulador Android**: `bfsremote://<token>@10.0.2.2:8787`
- **Simulador iOS**: `bfsremote://<token>@127.0.0.1:8787`

O agente já imprime essas duas variantes prontas no console.

Para descobrir o IP da máquina:

- macOS: `ipconfig getifaddr en0`
- Windows: `ipconfig` (procure o IPv4 da rede ativa)

---

## API do agente

| Método | Rota | Descrição |
| --- | --- | --- |
| GET | `/api/discover` | Identidade básica (sem token) |
| GET | `/api/qr.png` | QR code de conexão em PNG (sem token) |
| GET | `/api/info` | Nome, plataforma, versão, pasta de destino |
| POST | `/api/mouse/move` | `{ dx, dy }` move o cursor |
| POST | `/api/mouse/click` | `{ button, double }` clica |
| POST | `/api/mouse/button` | `{ button, down }` pressiona/solta botão |
| POST | `/api/mouse/scroll` | `{ dx, dy }` rola |
| POST | `/api/keyboard/type` | `{ text }` digita texto |
| POST | `/api/keyboard/key` | `{ key, modifiers }` tecla especial |
| GET | `/api/volume` | Volume atual e mute |
| POST | `/api/volume` | `{ volume }` define o volume (0–100) |
| POST | `/api/volume/mute` | Alterna mudo |
| POST | `/api/settings/upload-dir` | `{ path }` define a pasta de destino |
| GET | `/api/files/list` | Lista arquivos da pasta configurada |
| GET | `/api/files/download?name=...` | Download em stream de arquivo da pasta |
| POST | `/api/files/upload` | multipart `file` + `fileName` |
| DELETE | `/api/files/delete?name=...` | Remove arquivo da pasta de uploads |
| POST | `/api/host/update` | Envia zip com binários para auto-atualização do host |

---

## Central de Transferência Cross-Device (Mac <-> Windows <-> Android)

A aba **Arquivos** funciona como um Hub Unificado entre todos os dispositivos conectados na rede:

1. **Selecione a Origem:** Escolha entre **📱 Celular**, **💻 Mac** ou **🖥️ Windows**.
2. **Selecione o Destino:** Escolha para onde o arquivo será transferido (Celular, Mac ou Windows).
3. **Transferência Inteligente:**
   - **Celular ➔ Computador:** Envia fotos, documentos e vídeos do celular direto para a pasta de downloads do PC/Mac.
   - **Computador ➔ Celular:** Lista os arquivos do computador no app e permite baixar direto para a memória do celular.
   - **Mac ➔ Windows (via Celular):** O celular atua como ponte segura, puxando o arquivo do Mac e entregando no Windows com progresso em tempo real.

---

## Guia de Instalação e Testes no Windows

1. **Instale o .NET 10 SDK:** Baixe e instale o .NET 10 SDK no Windows (https://dotnet.microsoft.com/download).
2. **Clone ou copie o repositório:**
   ```powershell
   git clone https://github.com/BFSCode/BFSRemote.git
   cd BFSRemote\host
   ```
3. **Inicie o Host:**
   ```powershell
   dotnet run -c Release
   ```
4. **Firewall do Windows:** Quando o Windows perguntar, marque **Redes Privadas** e clique em "Permitir Acesso".
5. **Conecte pelo Celular:**
   - Abra o app no Android.
   - Aponte a câmera para o QR Code exibido no terminal do Windows ou digite a connection string gerada.
6. **Teste os Controles e Arquivos:**
   - Mova o cursor no trackpad virtual.
   - Abra o teclado e digite no Windows.
   - Vá na aba **Arquivos**, escolha o Windows como destino e envie um arquivo do celular ou do Mac para testar a transferência.

---

## Segurança

- Comunicação apenas na rede local, autenticada por token.
- O upload e download protegem contra *path traversal* (sanitizam o nome e validam que o destino fica dentro da pasta configurada).
- O endpoint `/api/qr.png` é aberto (sem token) por conveniência e **expõe o token a quem estiver na mesma rede**. Em redes não confiáveis, prefira parear pela UI nativa instalada ou pelo QR do **terminal** (exige acesso físico à máquina) e considere desativar esse endpoint.
- Para uso fora da rede local (intenção futura), recomenda-se colocar o agente atrás de uma VPN ou de um túnel com TLS — **não** expor a porta diretamente na internet.

## Próximas fases

1. Streaming de tela do Mac/Windows para o celular.
2. Sincronização automática de área de transferência (Universal Clipboard).
3. Controle direto Mac ➔ Windows estilo Synergy/Barrier.

