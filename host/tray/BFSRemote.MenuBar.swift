import AppKit
import ApplicationServices
import CoreImage
import CoreImage.CIFilterBuiltins
import Darwin

private struct PairingInfo {
    let machineName: String
    let host: String
    let port: Int
    let token: String
    let uploadDir: String

    var connectionString: String {
        "bfsremote://\(token)@\(host):\(port)"
    }

    var androidConnectionString: String {
        "bfsremote://\(token)@10.0.2.2:\(port)"
    }

    var iosConnectionString: String {
        "bfsremote://\(token)@127.0.0.1:\(port)"
    }
}

private struct MeshPeerItem: Codable {
    let id: String?
    let name: String?
    let platform: String?
    let host: String?
    let port: Int?
    let token: String?
    let lastSeenAt: String?
    let isOnline: Bool?
}

private struct PeersApiResponse: Codable {
    let peers: [MeshPeerItem]?
}

private final class DragDropZoneView: NSView {
    var onFilesDropped: (([URL]) -> Void)?

    override init(frame frameRect: NSRect) {
        super.init(frame: frameRect)
        registerForDraggedTypes([.fileURL])
        wantsLayer = true
        layer?.cornerRadius = 14
        layer?.borderWidth = 2
        layer?.borderColor = NSColor.separatorColor.cgColor
    }

    required init?(coder: NSCoder) {
        super.init(coder: coder)
        registerForDraggedTypes([.fileURL])
    }

    override func draggingEntered(_ sender: NSDraggingInfo) -> NSDragOperation {
        layer?.borderColor = NSColor.controlAccentColor.cgColor
        layer?.backgroundColor = NSColor.controlAccentColor.withAlphaComponent(0.08).cgColor
        return .copy
    }

    override func draggingExited(_ sender: NSDraggingInfo?) {
        layer?.borderColor = NSColor.separatorColor.cgColor
        layer?.backgroundColor = NSColor.clear.cgColor
    }

    override func prepareForDragOperation(_ sender: NSDraggingInfo) -> Bool {
        true
    }

    override func performDragOperation(_ sender: NSDraggingInfo) -> Bool {
        layer?.borderColor = NSColor.separatorColor.cgColor
        layer?.backgroundColor = NSColor.clear.cgColor

        guard let pasteboard = sender.draggingPasteboard.readObjects(forClasses: [NSURL.self], options: nil) as? [URL] else {
            return false
        }
        let fileURLs = pasteboard.filter { $0.isFileURL }
        if !fileURLs.isEmpty {
            onFilesDropped?(fileURLs)
            return true
        }
        return false
    }
}

private final class DashboardWindowController: NSWindowController {
    private let loadInfo: () -> PairingInfo?
    private var currentInfo: PairingInfo?
    private var peers: [MeshPeerItem] = []

    // UI Elements
    private let segmentedControl = NSSegmentedControl(labels: ["🌐 Dispositivos", "📁 Transferência", "🔑 Pareamento"], trackingMode: .selectOne, target: nil, action: nil)
    private let headerTitle = NSTextField(labelWithString: "BFS Remote")
    private let headerSubtitle = NSTextField(labelWithString: "Conectando...")
    private let tabContainer = NSView()

    // Views for tabs
    private let devicesView = NSView()
    private let transferView = NSView()
    private let pairingView = NSView()

    // Devices tab views
    private let devicesStack = NSStackView()

    // Transfer tab views
    private let targetPeerPopup = NSPopUpButton(frame: .zero, pullsDown: false)
    private let transferDropZone = DragDropZoneView()
    private let transferProgressBar = NSProgressIndicator()
    private let transferStatusLabel = NSTextField(labelWithString: "Arraste arquivos ou clique no botão abaixo para transferir.")

    // Pairing tab views
    private let qrImageView = NSImageView()
    private let machineField = DashboardWindowController.makeValueField(fontSize: 14, bold: true)
    private let addressField = DashboardWindowController.makeValueField(fontSize: 13)
    private let tokenField = DashboardWindowController.makeValueField(fontSize: 13)
    private let connectionField = DashboardWindowController.makeValueField(fontSize: 13)
    private let androidField = DashboardWindowController.makeValueField(fontSize: 12)
    private let iosField = DashboardWindowController.makeValueField(fontSize: 12)
    private let pairingStatusField = DashboardWindowController.makeLabel(fontSize: 12, color: .secondaryLabelColor)

    init(loadInfo: @escaping () -> PairingInfo?) {
        self.loadInfo = loadInfo
        super.init(window: nil)
        self.window = buildWindow()
        segmentedControl.target = self
        segmentedControl.action = #selector(tabChanged(_:))
        refresh(nil)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) {
        nil
    }

    func showWindowAndActivate() {
        refresh(nil)
        guard let window else { return }
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    @objc private func tabChanged(_ sender: NSSegmentedControl) {
        let index = sender.selectedSegment
        devicesView.isHidden = index != 0
        transferView.isHidden = index != 1
        pairingView.isHidden = index != 2
    }

    @objc private func refresh(_ sender: Any?) {
        guard let info = loadInfo() else {
            headerSubtitle.stringValue = "Agente local indisponível"
            currentInfo = nil
            return
        }

        currentInfo = info
        headerSubtitle.stringValue = "💻 \(info.machineName) • \(info.host):\(info.port) • 🟢 Ativo"

        // Update Pairing tab
        machineField.stringValue = info.machineName
        addressField.stringValue = "\(info.host):\(info.port)"
        tokenField.stringValue = info.token
        connectionField.stringValue = info.connectionString
        androidField.stringValue = info.androidConnectionString
        iosField.stringValue = info.iosConnectionString
        qrImageView.image = makeQrImage(from: info.connectionString)
        pairingStatusField.stringValue = "Escaneie no celular ou copie a connection string."

        fetchPeers()
    }

    private func fetchPeers() {
        guard let info = currentInfo, let url = URL(string: "http://127.0.0.1:\(info.port)/api/peers") else { return }
        var request = URLRequest(url: url)
        request.setValue(info.token, forHTTPHeaderField: "X-Auth-Token")

        URLSession.shared.dataTask(with: request) { [weak self] data, _, error in
            guard let self = self, let data = data, error == nil else { return }
            do {
                let res = try JSONDecoder().decode(PeersApiResponse.self, from: data)
                DispatchQueue.main.async {
                    self.peers = res.peers ?? []
                    self.updateDevicesList()
                    self.updateTargetPopup()
                }
            } catch {
                print("[BFS] Erro ao decodificar peers: \(error)")
            }
        }.resume()
    }

    private func updateDevicesList() {
        devicesStack.arrangedSubviews.forEach { $0.removeFromSuperview() }

        // Card do Host Local
        if let info = currentInfo {
            let localCard = makeDeviceCard(
                icon: "💻",
                title: "\(info.machineName) (Este Mac)",
                subtitle: "\(info.host):\(info.port)",
                statusText: "🟢 Ativo (Local)",
                statusColor: .systemGreen,
                onSend: nil,
                onDelete: nil
            )
            devicesStack.addArrangedSubview(localCard)
        }

        // Cards dos Peers Conectados
        if peers.isEmpty {
            let emptyLabel = DashboardWindowController.makeLabel(
                fontSize: 13,
                color: .secondaryLabelColor
            )
            emptyLabel.alignment = .center
            emptyLabel.stringValue = "Nenhum outro computador conectado na malha.\nAo conectar seu celular ao Windows e ao Mac, eles aparecerão aqui automaticamente!"
            devicesStack.addArrangedSubview(emptyLabel)
        } else {
            for peer in peers {
                let name = peer.name ?? "Computador"
                let host = peer.host ?? ""
                let port = peer.port ?? 8787
                let token = peer.token ?? ""
                let isOnline = peer.isOnline ?? false
                let icon = peer.platform?.lowercased() == "windows" ? "🖥️" : (peer.platform?.lowercased() == "mac" ? "💻" : "📱")

                let card = makeDeviceCard(
                    icon: icon,
                    title: name,
                    subtitle: "\(host):\(port)",
                    statusText: isOnline ? "🟢 Online" : "🔴 Offline",
                    statusColor: isOnline ? .systemGreen : .systemRed,
                    onSend: { [weak self] in
                        self?.promptSendFileToPeer(host: host, port: port, token: token, peerName: name)
                    },
                    onDelete: nil
                )
                devicesStack.addArrangedSubview(card)
            }
        }
    }

    private func updateTargetPopup() {
        targetPeerPopup.removeAllItems()
        if peers.isEmpty {
            targetPeerPopup.addItem(withTitle: "Nenhum dispositivo disponível")
            targetPeerPopup.isEnabled = false
        } else {
            targetPeerPopup.isEnabled = true
            for peer in peers {
                let icon = peer.platform?.lowercased() == "windows" ? "🖥️" : "💻"
                let title = "\(icon) \(peer.name ?? "Dispositivo") (\(peer.host ?? ""))"
                targetPeerPopup.addItem(withTitle: title)
            }
        }
    }

    private func promptSendFileToPeer(host: String, port: Int, token: String, peerName: String) {
        let panel = NSOpenPanel()
        panel.canChooseFiles = true
        panel.canChooseDirectories = false
        panel.allowsMultipleSelection = true
        panel.prompt = "Enviar para \(peerName)"

        if panel.runModal() == .OK {
            for url in panel.urls {
                uploadFile(url: url, targetHost: host, targetPort: port, targetToken: token, peerName: peerName)
            }
        }
    }

    @objc private func chooseFilesForTransfer() {
        guard let selectedPeer = getSelectedPeer() else {
            showAlert(title: "Nenhum destino", message: "Conecte-se a outro computador primeiro para transferir arquivos.")
            return
        }
        let host = selectedPeer.host ?? ""
        let port = selectedPeer.port ?? 8787
        let token = selectedPeer.token ?? ""
        let name = selectedPeer.name ?? "Computador"

        promptSendFileToPeer(host: host, port: port, token: token, peerName: name)
    }

    private func getSelectedPeer() -> MeshPeerItem? {
        let index = targetPeerPopup.indexOfSelectedItem
        guard index >= 0 && index < peers.count else { return nil }
        return peers[index]
    }

    private func uploadFile(url: URL, targetHost: String, targetPort: Int, targetToken: String, peerName: String) {
        let fileName = url.lastPathComponent
        transferProgressBar.isHidden = false
        transferProgressBar.isIndeterminate = true
        transferProgressBar.startAnimation(nil)
        transferStatusLabel.stringValue = "Enviando '\(fileName)' para \(peerName)..."

        guard let uploadUrl = URL(string: "http://\(targetHost):\(targetPort)/api/files/upload") else {
            transferStatusLabel.stringValue = "Erro: URL do destino inválida."
            transferProgressBar.stopAnimation(nil)
            transferProgressBar.isHidden = true
            return
        }

        guard let fileData = try? Data(contentsOf: url) else {
            transferStatusLabel.stringValue = "Erro ao ler arquivo local."
            transferProgressBar.stopAnimation(nil)
            transferProgressBar.isHidden = true
            return
        }

        let boundary = "Boundary-\(UUID().uuidString)"
        var request = URLRequest(url: uploadUrl)
        request.httpMethod = "POST"
        request.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
        request.setValue(targetToken, forHTTPHeaderField: "X-Auth-Token")

        var body = Data()
        body.append("--\(boundary)\r\n".data(using: .utf8)!)
        body.append("Content-Disposition: form-data; name=\"file\"; filename=\"\(fileName)\"\r\n".data(using: .utf8)!)
        body.append("Content-Type: application/octet-stream\r\n\r\n".data(using: .utf8)!)
        body.append(fileData)
        body.append("\r\n".data(using: .utf8)!)
        body.append("--\(boundary)--\r\n".data(using: .utf8)!)

        let task = URLSession.shared.uploadTask(with: request, from: body) { [weak self] _, response, error in
            DispatchQueue.main.async {
                self?.transferProgressBar.stopAnimation(nil)
                self?.transferProgressBar.isHidden = true

                if let error = error {
                    self?.transferStatusLabel.stringValue = "Falha no envio: \(error.localizedDescription)"
                    self?.showAlert(title: "Falha na transferência", message: "Não foi possível enviar o arquivo: \(error.localizedDescription)")
                    return
                }

                if let http = response as? HTTPURLResponse, (200...299).contains(http.statusCode) {
                    self?.transferStatusLabel.stringValue = "✅ Arquivo '\(fileName)' enviado com sucesso para \(peerName)!"
                } else {
                    let code = (response as? HTTPURLResponse)?.statusCode ?? -1
                    self?.transferStatusLabel.stringValue = "Falha no envio (HTTP \(code))."
                }
            }
        }
        task.resume()
    }

    private func makeDeviceCard(
        icon: String,
        title: String,
        subtitle: String,
        statusText: String,
        statusColor: NSColor,
        onSend: (() -> Void)?,
        onDelete: (() -> Void)?
    ) -> NSView {
        let card = NSView()
        card.wantsLayer = true
        card.layer?.backgroundColor = NSColor.controlBackgroundColor.cgColor
        card.layer?.cornerRadius = 10
        card.layer?.borderWidth = 1
        card.layer?.borderColor = NSColor.separatorColor.cgColor

        let iconLabel = NSTextField(labelWithString: icon)
        iconLabel.font = .systemFont(ofSize: 26)

        let titleField = NSTextField(labelWithString: title)
        titleField.font = .boldSystemFont(ofSize: 14)

        let subField = NSTextField(labelWithString: subtitle)
        subField.font = .systemFont(ofSize: 12)
        subField.textColor = .secondaryLabelColor

        let badge = NSTextField(labelWithString: statusText)
        badge.font = .boldSystemFont(ofSize: 11)
        badge.textColor = statusColor

        let infoStack = NSStackView(views: [titleField, subField, badge])
        infoStack.orientation = .vertical
        infoStack.alignment = .leading
        infoStack.spacing = 2

        let rowStack = NSStackView(views: [iconLabel, infoStack])
        rowStack.orientation = .horizontal
        rowStack.alignment = .centerY
        rowStack.spacing = 12

        card.addSubview(rowStack)
        rowStack.translatesAutoresizingMaskIntoConstraints = false

        NSLayoutConstraint.activate([
            rowStack.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 12),
            rowStack.centerYAnchor.constraint(equalTo: card.centerYAnchor),
        ])

        if let onSend = onSend {
            let sendBtn = DashboardWindowController.makeButton(title: "📤 Enviar Arquivo", action: nil)
            let closureHandler = ClosureActionHandler(action: onSend)
            sendBtn.target = closureHandler
            sendBtn.action = #selector(ClosureActionHandler.invoke)
            objc_setAssociatedObject(sendBtn, "closureHandler", closureHandler, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)

            card.addSubview(sendBtn)
            sendBtn.translatesAutoresizingMaskIntoConstraints = false
            NSLayoutConstraint.activate([
                sendBtn.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -12),
                sendBtn.centerYAnchor.constraint(equalTo: card.centerYAnchor),
            ])
        }

        card.heightAnchor.constraint(equalToConstant: 72).isActive = true
        return card
    }

    @objc private func openDownloadsFolder() {
        guard let info = currentInfo else { return }
        let url = URL(fileURLWithPath: info.uploadDir)
        NSWorkspace.shared.open(url)
    }

    @objc private func addDeviceManually() {
        let alert = NSAlert()
        alert.messageText = "Parear Novo Computador na Rede"
        alert.informativeText = "Digite o endereço IP, porta e token do outro computador:"
        alert.addButton(withTitle: "Adicionar")
        alert.addButton(withTitle: "Cancelar")

        let stack = NSStackView()
        stack.orientation = .vertical
        stack.spacing = 8

        let nameInput = NSTextField(string: "Windows PC")
        let hostInput = NSTextField(string: "192.168.")
        let portInput = NSTextField(string: "8787")
        let tokenInput = NSTextField()

        nameInput.placeholderString = "Nome (ex: Windows PC)"
        hostInput.placeholderString = "IP (ex: 192.168.0.150)"
        portInput.placeholderString = "Porta (8787)"
        tokenInput.placeholderString = "Token do outro computador"

        stack.addArrangedSubview(nameInput)
        stack.addArrangedSubview(hostInput)
        stack.addArrangedSubview(portInput)
        stack.addArrangedSubview(tokenInput)
        stack.frame = NSRect(x: 0, y: 0, width: 280, height: 120)

        alert.accessoryView = stack
        if alert.runModal() == .alertFirstButtonReturn {
            let name = nameInput.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
            let host = hostInput.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
            let port = Int(portInput.stringValue) ?? 8787
            let token = tokenInput.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)

            if !host.isEmpty && !token.isEmpty {
                syncManualPeer(name: name, host: host, port: port, token: token)
            }
        }
    }

    private func syncManualPeer(name: String, host: String, port: Int, token: String) {
        guard let info = currentInfo, let url = URL(string: "http://127.0.0.1:\(info.port)/api/peers/sync") else { return }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue(info.token, forHTTPHeaderField: "X-Auth-Token")

        let peerData: [[String: Any]] = [[
            "Id": token,
            "Name": name,
            "Platform": "windows",
            "Host": host,
            "Port": port,
            "Token": token
        ]]

        request.httpBody = try? JSONSerialization.data(withJSONObject: peerData)
        URLSession.shared.dataTask(with: request) { [weak self] _, _, _ in
            DispatchQueue.main.async {
                self?.refresh(nil)
            }
        }.resume()
    }

    @objc private func copyToken(_ sender: Any?) {
        guard let token = currentInfo?.token else { return }
        copy(text: token, status: "Token copiado.")
    }

    @objc private func copyConnection(_ sender: Any?) {
        guard let connectionString = currentInfo?.connectionString else { return }
        copy(text: connectionString, status: "Connection string copiada.")
    }

    private func copy(text: String, status: String) {
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString(text, forType: .string)
        pairingStatusField.stringValue = status
    }

    private func showAlert(title: String, message: String) {
        let alert = NSAlert()
        alert.messageText = title
        alert.informativeText = message
        alert.runModal()
    }

    private func buildWindow() -> NSWindow {
        let window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 560, height: 680),
            styleMask: [.titled, .closable, .miniaturizable],
            backing: .buffered,
            defer: false)
        window.title = "BFS Remote — Central de Controle e Arquivos"
        window.isReleasedWhenClosed = false
        window.center()

        let contentView = NSView()
        contentView.translatesAutoresizingMaskIntoConstraints = false
        window.contentView = contentView

        // Header
        headerTitle.font = .boldSystemFont(ofSize: 18)
        headerSubtitle.font = .systemFont(ofSize: 12)
        headerSubtitle.textColor = .secondaryLabelColor

        let openFolderBtn = DashboardWindowController.makeButton(title: "📂 Abrir Downloads", action: #selector(openDownloadsFolder))

        let headerTextStack = NSStackView(views: [headerTitle, headerSubtitle])
        headerTextStack.orientation = .vertical
        headerTextStack.alignment = .leading
        headerTextStack.spacing = 2

        let headerStack = NSStackView(views: [headerTextStack, openFolderBtn])
        headerStack.orientation = .horizontal
        headerStack.alignment = .centerY
        headerStack.distribution = .equalSpacing

        // Tabs Segmented Control
        segmentedControl.selectedSegment = 0

        // Build Tab Views
        buildDevicesTabView()
        buildTransferTabView()
        buildPairingTabView()

        tabContainer.addSubview(devicesView)
        tabContainer.addSubview(transferView)
        tabContainer.addSubview(pairingView)

        devicesView.translatesAutoresizingMaskIntoConstraints = false
        transferView.translatesAutoresizingMaskIntoConstraints = false
        pairingView.translatesAutoresizingMaskIntoConstraints = false

        NSLayoutConstraint.activate([
            devicesView.topAnchor.constraint(equalTo: tabContainer.topAnchor),
            devicesView.leadingAnchor.constraint(equalTo: tabContainer.leadingAnchor),
            devicesView.trailingAnchor.constraint(equalTo: tabContainer.trailingAnchor),
            devicesView.bottomAnchor.constraint(equalTo: tabContainer.bottomAnchor),

            transferView.topAnchor.constraint(equalTo: tabContainer.topAnchor),
            transferView.leadingAnchor.constraint(equalTo: tabContainer.leadingAnchor),
            transferView.trailingAnchor.constraint(equalTo: tabContainer.trailingAnchor),
            transferView.bottomAnchor.constraint(equalTo: tabContainer.bottomAnchor),

            pairingView.topAnchor.constraint(equalTo: tabContainer.topAnchor),
            pairingView.leadingAnchor.constraint(equalTo: tabContainer.leadingAnchor),
            pairingView.trailingAnchor.constraint(equalTo: tabContainer.trailingAnchor),
            pairingView.bottomAnchor.constraint(equalTo: tabContainer.bottomAnchor),
        ])

        transferView.isHidden = true
        pairingView.isHidden = true

        contentView.addSubview(headerStack)
        contentView.addSubview(segmentedControl)
        contentView.addSubview(tabContainer)

        headerStack.translatesAutoresizingMaskIntoConstraints = false
        segmentedControl.translatesAutoresizingMaskIntoConstraints = false
        tabContainer.translatesAutoresizingMaskIntoConstraints = false

        NSLayoutConstraint.activate([
            headerStack.topAnchor.constraint(equalTo: contentView.topAnchor, constant: 18),
            headerStack.leadingAnchor.constraint(equalTo: contentView.leadingAnchor, constant: 20),
            headerStack.trailingAnchor.constraint(equalTo: contentView.trailingAnchor, constant: -20),

            segmentedControl.topAnchor.constraint(equalTo: headerStack.bottomAnchor, constant: 14),
            segmentedControl.leadingAnchor.constraint(equalTo: contentView.leadingAnchor, constant: 20),
            segmentedControl.trailingAnchor.constraint(equalTo: contentView.trailingAnchor, constant: -20),
            segmentedControl.heightAnchor.constraint(equalToConstant: 28),

            tabContainer.topAnchor.constraint(equalTo: segmentedControl.bottomAnchor, constant: 16),
            tabContainer.leadingAnchor.constraint(equalTo: contentView.leadingAnchor, constant: 20),
            tabContainer.trailingAnchor.constraint(equalTo: contentView.trailingAnchor, constant: -20),
            tabContainer.bottomAnchor.constraint(equalTo: contentView.bottomAnchor, constant: -18),
        ])

        return window
    }

    private func buildDevicesTabView() {
        devicesStack.orientation = .vertical
        devicesStack.alignment = .leading
        devicesStack.spacing = 10
        devicesStack.translatesAutoresizingMaskIntoConstraints = false

        let scrollView = NSScrollView()
        scrollView.hasVerticalScroller = true
        scrollView.documentView = devicesStack
        scrollView.drawsBackground = false
        scrollView.translatesAutoresizingMaskIntoConstraints = false

        let refreshBtn = DashboardWindowController.makeButton(title: "🔄 Atualizar", action: #selector(refresh(_:)))
        let addBtn = DashboardWindowController.makeButton(title: "+ Adicionar Manualmente", action: #selector(addDeviceManually))

        let bottomStack = NSStackView(views: [refreshBtn, addBtn])
        bottomStack.orientation = .horizontal
        bottomStack.spacing = 10
        bottomStack.translatesAutoresizingMaskIntoConstraints = false

        devicesView.addSubview(scrollView)
        devicesView.addSubview(bottomStack)

        NSLayoutConstraint.activate([
            scrollView.topAnchor.constraint(equalTo: devicesView.topAnchor),
            scrollView.leadingAnchor.constraint(equalTo: devicesView.leadingAnchor),
            scrollView.trailingAnchor.constraint(equalTo: devicesView.trailingAnchor),
            scrollView.bottomAnchor.constraint(equalTo: bottomStack.topAnchor, constant: -12),

            devicesStack.widthAnchor.constraint(equalTo: scrollView.widthAnchor, constant: -16),

            bottomStack.leadingAnchor.constraint(equalTo: devicesView.leadingAnchor),
            bottomStack.trailingAnchor.constraint(equalTo: devicesView.trailingAnchor),
            bottomStack.bottomAnchor.constraint(equalTo: devicesView.bottomAnchor),
        ])
    }

    private func buildTransferTabView() {
        let destLabel = DashboardWindowController.makeLabel(fontSize: 13, color: .labelColor)
        destLabel.stringValue = "Enviar arquivo para:"
        destLabel.font = .boldSystemFont(ofSize: 13)

        let targetRow = NSStackView(views: [destLabel, targetPeerPopup])
        targetRow.orientation = .horizontal
        targetRow.alignment = .centerY
        targetRow.spacing = 8

        // Drag Drop Zone Setup
        let dropIcon = NSTextField(labelWithString: "☁️")
        dropIcon.font = .systemFont(ofSize: 42)
        dropIcon.alignment = .center

        let dropMain = NSTextField(labelWithString: "Arraste arquivos aqui")
        dropMain.font = .boldSystemFont(ofSize: 16)
        dropMain.alignment = .center

        let dropSub = NSTextField(labelWithString: "Solte arquivos do Finder para enviar diretamente ao destino selecionado.")
        dropSub.font = .systemFont(ofSize: 12)
        dropSub.textColor = .secondaryLabelColor
        dropSub.alignment = .center

        let dropInnerStack = NSStackView(views: [dropIcon, dropMain, dropSub])
        dropInnerStack.orientation = .vertical
        dropInnerStack.alignment = .centerX
        dropInnerStack.spacing = 6
        dropInnerStack.translatesAutoresizingMaskIntoConstraints = false

        transferDropZone.addSubview(dropInnerStack)
        transferDropZone.onFilesDropped = { [weak self] urls in
            guard let self = self, let peer = self.getSelectedPeer() else {
                self?.showAlert(title: "Destino inválido", message: "Selecione um computador de destino antes de enviar.")
                return
            }
            for url in urls {
                self.uploadFile(url: url, targetHost: peer.host ?? "", targetPort: peer.port ?? 8787, targetToken: peer.token ?? "", peerName: peer.name ?? "Destino")
            }
        }

        let pickFileBtn = DashboardWindowController.makeButton(title: "📁 Escolher Arquivo do Mac...", action: #selector(chooseFilesForTransfer))

        transferProgressBar.isIndeterminate = true
        transferProgressBar.isHidden = true
        transferProgressBar.style = .bar

        transferStatusLabel.font = .systemFont(ofSize: 12)
        transferStatusLabel.textColor = .secondaryLabelColor
        transferStatusLabel.alignment = .center

        let stack = NSStackView(views: [targetRow, transferDropZone, pickFileBtn, transferProgressBar, transferStatusLabel])
        stack.orientation = .vertical
        stack.alignment = .centerX
        stack.spacing = 14
        stack.translatesAutoresizingMaskIntoConstraints = false

        transferView.addSubview(stack)

        NSLayoutConstraint.activate([
            stack.topAnchor.constraint(equalTo: transferView.topAnchor, constant: 8),
            stack.leadingAnchor.constraint(equalTo: transferView.leadingAnchor),
            stack.trailingAnchor.constraint(equalTo: transferView.trailingAnchor),
            stack.bottomAnchor.constraint(lessThanOrEqualTo: transferView.bottomAnchor),

            targetRow.widthAnchor.constraint(equalTo: stack.widthAnchor),
            transferDropZone.widthAnchor.constraint(equalTo: stack.widthAnchor),
            transferDropZone.heightAnchor.constraint(equalToConstant: 220),

            dropInnerStack.centerXAnchor.constraint(equalTo: transferDropZone.centerXAnchor),
            dropInnerStack.centerYAnchor.constraint(equalTo: transferDropZone.centerYAnchor),

            pickFileBtn.widthAnchor.constraint(equalToConstant: 240),
            transferProgressBar.widthAnchor.constraint(equalTo: stack.widthAnchor, constant: -40),
        ])
    }

    private func buildPairingTabView() {
        qrImageView.imageScaling = .scaleProportionallyUpOrDown
        qrImageView.wantsLayer = true
        qrImageView.layer?.backgroundColor = NSColor.white.cgColor
        qrImageView.layer?.cornerRadius = 14

        let refreshButton = DashboardWindowController.makeButton(title: "Atualizar", action: #selector(refresh(_:)))
        let copyTokenButton = DashboardWindowController.makeButton(title: "Copiar token", action: #selector(copyToken(_:)))
        let copyConnectionButton = DashboardWindowController.makeButton(title: "Copiar string", action: #selector(copyConnection(_:)))

        let buttons = NSStackView(views: [refreshButton, copyTokenButton, copyConnectionButton])
        buttons.orientation = .horizontal
        buttons.distribution = .fillEqually
        buttons.spacing = 10

        let stack = NSStackView(views: [
            DashboardWindowController.makeSection(title: "Maquina", valueView: machineField),
            DashboardWindowController.makeSection(title: "Endereco", valueView: addressField),
            DashboardWindowController.makeSection(title: "QR code", valueView: qrImageView),
            DashboardWindowController.makeSection(title: "Token", valueView: tokenField),
            DashboardWindowController.makeSection(title: "Connection string", valueView: connectionField),
            DashboardWindowController.makeSection(title: "Android emulator", valueView: androidField),
            DashboardWindowController.makeSection(title: "iOS simulator", valueView: iosField),
        ])
        stack.orientation = .vertical
        stack.alignment = .leading
        stack.spacing = 10
        stack.translatesAutoresizingMaskIntoConstraints = false

        pairingStatusField.alignment = .center

        let scrollView = NSScrollView()
        scrollView.hasVerticalScroller = true
        scrollView.documentView = stack
        scrollView.drawsBackground = false
        scrollView.translatesAutoresizingMaskIntoConstraints = false

        pairingView.addSubview(scrollView)
        pairingView.addSubview(buttons)
        pairingView.addSubview(pairingStatusField)

        buttons.translatesAutoresizingMaskIntoConstraints = false
        pairingStatusField.translatesAutoresizingMaskIntoConstraints = false

        NSLayoutConstraint.activate([
            scrollView.topAnchor.constraint(equalTo: pairingView.topAnchor),
            scrollView.leadingAnchor.constraint(equalTo: pairingView.leadingAnchor),
            scrollView.trailingAnchor.constraint(equalTo: pairingView.trailingAnchor),
            scrollView.bottomAnchor.constraint(equalTo: buttons.topAnchor, constant: -10),

            stack.widthAnchor.constraint(equalTo: scrollView.widthAnchor, constant: -16),
            qrImageView.widthAnchor.constraint(equalToConstant: 220),
            qrImageView.heightAnchor.constraint(equalToConstant: 220),

            buttons.leadingAnchor.constraint(equalTo: pairingView.leadingAnchor),
            buttons.trailingAnchor.constraint(equalTo: pairingView.trailingAnchor),
            buttons.bottomAnchor.constraint(equalTo: pairingStatusField.topAnchor, constant: -8),

            pairingStatusField.leadingAnchor.constraint(equalTo: pairingView.leadingAnchor),
            pairingStatusField.trailingAnchor.constraint(equalTo: pairingView.trailingAnchor),
            pairingStatusField.bottomAnchor.constraint(equalTo: pairingView.bottomAnchor),
        ])
    }

    private func makeQrImage(from text: String) -> NSImage? {
        let data = Data(text.utf8)
        let filter = CIFilter.qrCodeGenerator()
        filter.message = data
        filter.correctionLevel = "M"
        guard let output = filter.outputImage else { return nil }
        let scaled = output.transformed(by: CGAffineTransform(scaleX: 8, y: 8))
        let rep = NSCIImageRep(ciImage: scaled)
        let image = NSImage(size: rep.size)
        image.addRepresentation(rep)
        return image
    }

    private static func makeButton(title: String, action: Selector?) -> NSButton {
        let button = NSButton(title: title, target: nil, action: action)
        button.bezelStyle = .rounded
        return button
    }

    private static func makeLabel(fontSize: CGFloat, color: NSColor) -> NSTextField {
        let label = NSTextField(labelWithString: "")
        label.font = .systemFont(ofSize: fontSize)
        label.textColor = color
        label.lineBreakMode = .byWordWrapping
        label.maximumNumberOfLines = 0
        label.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        return label
    }

    private static func makeValueField(fontSize: CGFloat, bold: Bool = false) -> NSTextField {
        let field = NSTextField(labelWithString: "")
        field.font = bold ? .boldSystemFont(ofSize: fontSize) : .systemFont(ofSize: fontSize)
        field.lineBreakMode = .byWordWrapping
        field.maximumNumberOfLines = 0
        field.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        field.isSelectable = true
        return field
    }

    private static func makeSection(title: String, valueView: NSView) -> NSView {
        let titleLabel = NSTextField(labelWithString: title.uppercased())
        titleLabel.font = .boldSystemFont(ofSize: 11)
        titleLabel.textColor = .secondaryLabelColor

        let stack = NSStackView(views: [titleLabel, valueView])
        stack.orientation = .vertical
        stack.alignment = .leading
        stack.spacing = 4
        return stack
    }
}

private final class ClosureActionHandler: NSObject {
    private let action: () -> Void
    init(action: @escaping () -> Void) {
        self.action = action
    }
    @objc func invoke() {
        action()
    }
}

private struct DesktopGesturePreference: Codable {
    let domain: String
    let key: String
    let currentHost: Bool
    let value: Int?
}

private final class MacDesktopGestureSuspender {
    private let preferences: [(domain: String, key: String, currentHost: Bool)] = {
        let domains = [
            "com.apple.AppleMultitouchTrackpad",
            "com.apple.driver.AppleBluetoothMultitouch.trackpad",
        ]
        let keys = [
            "TrackpadThreeFingerHorizSwipeGesture",
            "TrackpadThreeFingerVertSwipeGesture",
            "TrackpadFourFingerHorizSwipeGesture",
            "TrackpadFourFingerVertSwipeGesture",
        ]

        return domains.flatMap { domain in
            keys.flatMap { key in
                [
                    (domain: domain, key: key, currentHost: false),
                    (domain: domain, key: key, currentHost: true),
                ]
            }
        }
    }()
    private let symbolicHotKeyIds = ["7", "8", "9", "10", "11", "79", "80", "81", "82"]
    private var isSuspended = false

    init() {
        restore()
    }

    private var backupURL: URL {
        let base = FileManager.default.homeDirectoryForCurrentUser
            .appendingPathComponent("Library/Application Support/BFSRemoteAgent")
        try? FileManager.default.createDirectory(at: base, withIntermediateDirectories: true)
        return base.appendingPathComponent("mac-desktop-gestures-backup.json")
    }

    private var symbolicHotKeysBackupURL: URL {
        backupURL.deletingLastPathComponent().appendingPathComponent("mac-symbolic-hotkeys-backup.plist")
    }

    func suspend() {
        guard !isSuspended else { return }

        if !FileManager.default.fileExists(atPath: backupURL.path) {
            let backup = preferences.map {
                DesktopGesturePreference(
                    domain: $0.domain,
                    key: $0.key,
                    currentHost: $0.currentHost,
                    value: readInt(domain: $0.domain, key: $0.key, currentHost: $0.currentHost))
            }
            if let data = try? JSONEncoder().encode(backup) {
                try? data.write(to: backupURL)
            }
        }
        backupSymbolicHotKeysIfNeeded()

        for preference in preferences {
            writeInt(0, domain: preference.domain, key: preference.key, currentHost: preference.currentHost)
        }
        setMissionControlSymbolicHotKeys(enabled: false)

        reloadPreferences()
        isSuspended = true
        print("[JARVIS] Gestos locais de desktop do macOS suspensos temporariamente.")
    }

    func restore() {
        let url = backupURL
        guard
            FileManager.default.fileExists(atPath: url.path),
            let data = try? Data(contentsOf: url),
            let backup = try? JSONDecoder().decode([DesktopGesturePreference].self, from: data)
        else {
            isSuspended = false
            return
        }

        for preference in backup {
            if let value = preference.value {
                writeInt(value, domain: preference.domain, key: preference.key, currentHost: preference.currentHost)
            } else {
                delete(domain: preference.domain, key: preference.key, currentHost: preference.currentHost)
            }
        }

        try? FileManager.default.removeItem(at: url)
        restoreSymbolicHotKeys()
        reloadPreferences()
        isSuspended = false
        print("[JARVIS] Gestos locais de desktop do macOS restaurados.")
    }

    private func readInt(domain: String, key: String, currentHost: Bool) -> Int? {
        let output = run("/usr/bin/defaults", defaultsArguments(["read", domain, key], currentHost: currentHost)) ?? ""
        return Int(output.trimmingCharacters(in: .whitespacesAndNewlines))
    }

    private func writeInt(_ value: Int, domain: String, key: String, currentHost: Bool) {
        _ = run("/usr/bin/defaults", defaultsArguments(["write", domain, key, "-int", "\(value)"], currentHost: currentHost))
    }

    private func delete(domain: String, key: String, currentHost: Bool) {
        _ = run("/usr/bin/defaults", defaultsArguments(["delete", domain, key], currentHost: currentHost))
    }

    private func defaultsArguments(_ arguments: [String], currentHost: Bool) -> [String] {
        currentHost ? ["-currentHost"] + arguments : arguments
    }

    private func reloadPreferences() {
        _ = run("/usr/bin/killall", ["cfprefsd"])
        _ = run("/usr/bin/killall", ["Dock"])
        _ = run("/usr/bin/killall", ["SystemUIServer"])
        _ = run("/usr/bin/killall", ["ControlCenter"])
    }

    private func backupSymbolicHotKeysIfNeeded() {
        let url = symbolicHotKeysBackupURL
        guard !FileManager.default.fileExists(atPath: url.path),
              let hotKeys = readSymbolicHotKeys(),
              let data = try? PropertyListSerialization.data(
                fromPropertyList: hotKeys,
                format: .xml,
                options: 0)
        else {
            return
        }

        try? data.write(to: url)
    }

    private func restoreSymbolicHotKeys() {
        let url = symbolicHotKeysBackupURL
        guard
            FileManager.default.fileExists(atPath: url.path),
            let data = try? Data(contentsOf: url),
            let plist = try? PropertyListSerialization.propertyList(from: data, options: [], format: nil),
            let hotKeys = plist as? [String: Any]
        else {
            return
        }

        writeSymbolicHotKeys(hotKeys)
        try? FileManager.default.removeItem(at: url)
    }

    private func setMissionControlSymbolicHotKeys(enabled: Bool) {
        guard var hotKeys = readSymbolicHotKeys() else { return }

        for id in symbolicHotKeyIds {
            guard var item = hotKeys[id] as? [String: Any] else { continue }
            item["enabled"] = enabled ? 1 : 0
            hotKeys[id] = item
        }

        writeSymbolicHotKeys(hotKeys)
    }

    private func readSymbolicHotKeys() -> [String: Any]? {
        UserDefaults(suiteName: "com.apple.symbolichotkeys")?
            .dictionary(forKey: "AppleSymbolicHotKeys")
    }

    private func writeSymbolicHotKeys(_ hotKeys: [String: Any]) {
        guard let defaults = UserDefaults(suiteName: "com.apple.symbolichotkeys") else { return }
        defaults.set(hotKeys, forKey: "AppleSymbolicHotKeys")
        defaults.synchronize()
    }

    private func run(_ executable: String, _ arguments: [String]) -> String? {
        let process = Process()
        process.executableURL = URL(fileURLWithPath: executable)
        process.arguments = arguments

        let pipe = Pipe()
        process.standardOutput = pipe
        process.standardError = Pipe()

        do {
            try process.run()
            process.waitUntilExit()
        } catch {
            return nil
        }

        let data = pipe.fileHandleForReading.readDataToEndOfFile()
        return String(data: data, encoding: .utf8)
    }
}

private final class RemoteControlBridge {
    private let targetHost = "192.168.18.26"
    private let targetPort = 8788
    private let targetToken = "fecf3caa91dd4b2f9a000c14397a05dd"
    private let desktopGestureSuspender = MacDesktopGestureSuspender()
    private var eventTap: CFMachPort?
    private var runLoopSource: CFRunLoopSource?
    private var gestureMonitor: Any?
    private var localGestureMonitor: Any?
    private var frozenMouseLocation: CGPoint?
    private var eventCount = 0
    private var gestureAccumX: CGFloat = 0
    private var gestureAccumY: CGFloat = 0
    private var lastWorkspaceGestureAt = Date.distantPast
    private var activeMouseButton: String?
    private var activeMouseButtonSentDown = false
    private var commandWasDown = false
    private var commandUsedInCombo = false
    var onStateChanged: ((Bool) -> Void)?

    var isActive: Bool {
        eventTap != nil
    }

    func toggle() {
        isActive ? stop() : start()
    }

    func start() {
        guard eventTap == nil else { return }

        let events: [CGEventType] = [
            .mouseMoved,
            .leftMouseDragged,
            .rightMouseDragged,
            .otherMouseDragged,
            .leftMouseDown,
            .leftMouseUp,
            .rightMouseDown,
            .rightMouseUp,
            .otherMouseDown,
            .otherMouseUp,
            .scrollWheel,
            .keyDown,
            .keyUp,
            .flagsChanged,
        ]
        var mask = events.reduce(CGEventMask(0)) { partial, type in
            partial | (CGEventMask(1) << CGEventMask(type.rawValue))
        }
        mask |= CGEventMask(1) << CGEventMask(14)

        let userInfo = Unmanaged.passUnretained(self).toOpaque()
        if !CGPreflightListenEventAccess() {
            _ = CGRequestListenEventAccess()
        }

        guard let tap = CGEvent.tapCreate(
            tap: .cghidEventTap,
            place: .headInsertEventTap,
            options: .defaultTap,
            eventsOfInterest: mask,
            callback: Self.eventTapCallback,
            userInfo: userInfo)
        else {
            showPermissionAlert()
            return
        }

        frozenMouseLocation = NSEvent.mouseLocation
        CGAssociateMouseAndMouseCursorPosition(boolean_t(0))
        desktopGestureSuspender.suspend()
        eventTap = tap
        runLoopSource = CFMachPortCreateRunLoopSource(kCFAllocatorDefault, tap, 0)
        if let runLoopSource {
            CFRunLoopAddSource(CFRunLoopGetMain(), runLoopSource, .commonModes)
        }
        CGEvent.tapEnable(tap: tap, enable: true)
        startGestureMonitors()
        eventCount = 0
        print("[JARVIS] Controle remoto ativado.")
        onStateChanged?(true)
    }

    func stop() {
        stopGestureMonitors()
        desktopGestureSuspender.restore()
        CGAssociateMouseAndMouseCursorPosition(boolean_t(1))
        if let frozenMouseLocation {
            CGWarpMouseCursorPosition(frozenMouseLocation)
        }
        if let tap = eventTap {
            CGEvent.tapEnable(tap: tap, enable: false)
        }
        if let runLoopSource {
            CFRunLoopRemoveSource(CFRunLoopGetMain(), runLoopSource, .commonModes)
        }
        runLoopSource = nil
        eventTap = nil
        frozenMouseLocation = nil
        activeMouseButton = nil
        activeMouseButtonSentDown = false
        commandWasDown = false
        commandUsedInCombo = false
        print("[JARVIS] Controle remoto desativado.")
        DispatchQueue.main.async {
            self.onStateChanged?(false)
        }
    }

    private func startGestureMonitors() {
        let mask: NSEvent.EventTypeMask = [
            .swipe,
            .gesture,
            .beginGesture,
            .endGesture,
        ]

        gestureMonitor = NSEvent.addGlobalMonitorForEvents(matching: mask) { [weak self] event in
            self?.handleGestureEvent(event)
        }

        localGestureMonitor = NSEvent.addLocalMonitorForEvents(matching: mask) { [weak self] event in
            self?.handleGestureEvent(event)
            return nil
        }
    }

    private func stopGestureMonitors() {
        if let gestureMonitor {
            NSEvent.removeMonitor(gestureMonitor)
        }
        if let localGestureMonitor {
            NSEvent.removeMonitor(localGestureMonitor)
        }
        gestureMonitor = nil
        localGestureMonitor = nil
        gestureAccumX = 0
        gestureAccumY = 0
    }

    private func handleGestureEvent(_ event: NSEvent) {
        switch event.type {
        case .beginGesture:
            gestureAccumX = 0
            gestureAccumY = 0
        case .swipe, .gesture:
            gestureAccumX += event.deltaX
            gestureAccumY += event.deltaY
            sendWorkspaceGestureIfNeeded()
        case .endGesture:
            sendWorkspaceGestureIfNeeded(force: true)
            gestureAccumX = 0
            gestureAccumY = 0
        default:
            break
        }
    }

    private func sendWorkspaceGestureIfNeeded(force: Bool = false) {
        let threshold: CGFloat = force ? 0.25 : 0.8
        let now = Date()
        guard now.timeIntervalSince(lastWorkspaceGestureAt) > 0.45 else { return }

        let absX = abs(gestureAccumX)
        let absY = abs(gestureAccumY)
        guard max(absX, absY) >= threshold else { return }

        if absX > absY {
            post(path: "/api/mouse/workspace-switch", body: [
                "dx": gestureAccumX < 0 ? -1 : 1,
                "dy": 0,
            ])
        } else {
            post(path: "/api/mouse/workspace-switch", body: [
                "dx": 0,
                "dy": gestureAccumY > 0 ? -1 : 1,
            ])
        }

        lastWorkspaceGestureAt = now
        gestureAccumX = 0
        gestureAccumY = 0
    }

    private static let eventTapCallback: CGEventTapCallBack = { _, type, event, userInfo in
        guard let userInfo else {
            return Unmanaged.passUnretained(event)
        }

        let bridge = Unmanaged<RemoteControlBridge>
            .fromOpaque(userInfo)
            .takeUnretainedValue()

        if type == .tapDisabledByTimeout || type == .tapDisabledByUserInput {
            if let tap = bridge.eventTap {
                CGEvent.tapEnable(tap: tap, enable: true)
            }
            print("[JARVIS] Event tap reativado apos timeout/input.")
            return nil
        }

        bridge.handle(type: type, event: event)
        return nil
    }

    private func handle(type: CGEventType, event: CGEvent) {
        if type == .keyDown && isEmergencyShortcut(event) {
            stop()
            return
        }

        switch type {
        case .mouseMoved, .leftMouseDragged, .rightMouseDragged, .otherMouseDragged:
            eventCount += 1
            if eventCount == 1 {
                print("[JARVIS] Recebendo eventos do mouse.")
            }
            let dx = Int(event.getIntegerValueField(.mouseEventDeltaX))
            let dy = Int(event.getIntegerValueField(.mouseEventDeltaY))
            if dx != 0 || dy != 0 {
                if let button = activeMouseButton, !activeMouseButtonSentDown {
                    post(path: "/api/mouse/button", body: ["button": button, "down": true])
                    activeMouseButtonSentDown = true
                }
                post(path: "/api/mouse/move", body: ["dx": dx, "dy": dy])
            }
            if let frozenMouseLocation {
                CGWarpMouseCursorPosition(frozenMouseLocation)
            }

        case .leftMouseDown:
            beginMouseButton("left")
        case .leftMouseUp:
            endMouseButton("left")
        case .rightMouseDown:
            beginMouseButton("right")
        case .rightMouseUp:
            endMouseButton("right")
        case .otherMouseDown:
            beginMouseButton("middle")
        case .otherMouseUp:
            endMouseButton("middle")

        case .scrollWheel:
            let dy = Int(event.getIntegerValueField(.scrollWheelEventDeltaAxis1))
            let dx = Int(event.getIntegerValueField(.scrollWheelEventDeltaAxis2))
            if dx != 0 || dy != 0 {
                post(path: "/api/mouse/scroll", body: ["dx": dx, "dy": dy])
            }

        case .keyDown:
            if event.flags.contains(.maskCommand) {
                commandUsedInCombo = true
            }
            if shouldSendText(for: event), let text = printableText(for: event) {
                post(path: "/api/keyboard/type", body: ["text": text])
                return
            }
            guard let key = Self.keyName(for: event) else { return }
            post(path: "/api/keyboard/key", body: [
                "key": key,
                "modifiers": modifierNames(for: event),
            ])

        case .flagsChanged:
            handleModifierChange(event)

        default:
            break
        }
    }

    private func beginMouseButton(_ button: String) {
        activeMouseButton = button
        activeMouseButtonSentDown = false
    }

    private func endMouseButton(_ button: String) {
        guard activeMouseButton == button else {
            post(path: "/api/mouse/click", body: ["button": button, "double": false])
            return
        }

        if activeMouseButtonSentDown {
            post(path: "/api/mouse/button", body: ["button": button, "down": false])
        } else {
            post(path: "/api/mouse/click", body: ["button": button, "double": false])
        }

        activeMouseButton = nil
        activeMouseButtonSentDown = false
    }

    private func handleModifierChange(_ event: CGEvent) {
        let commandIsDown = event.flags.contains(.maskCommand)
        if commandIsDown && !commandWasDown {
            commandUsedInCombo = false
        } else if !commandIsDown && commandWasDown {
            if !commandUsedInCombo {
                post(path: "/api/keyboard/key", body: [
                    "key": "win",
                    "modifiers": [],
                ])
            }
            commandUsedInCombo = false
        }
        commandWasDown = commandIsDown
    }

    private func shouldSendText(for event: CGEvent) -> Bool {
        let flags = event.flags
        return !flags.contains(.maskCommand) && !flags.contains(.maskControl)
    }

    private func printableText(for event: CGEvent) -> String? {
        var length = 0
        var chars = [UniChar](repeating: 0, count: 8)
        event.keyboardGetUnicodeString(
            maxStringLength: chars.count,
            actualStringLength: &length,
            unicodeString: &chars)

        guard length > 0 else { return nil }
        let text = String(utf16CodeUnits: chars, count: length)
        guard text.rangeOfCharacter(from: .controlCharacters) == nil else { return nil }
        return text.isEmpty ? nil : text
    }

    private func isEmergencyShortcut(_ event: CGEvent) -> Bool {
        let flags = event.flags
        let keyCode = event.getIntegerValueField(.keyboardEventKeycode)
        return keyCode == 0x35 &&
            flags.contains(.maskControl) &&
            flags.contains(.maskAlternate) &&
            flags.contains(.maskCommand)
    }

    private func modifierNames(for event: CGEvent) -> [String] {
        let flags = event.flags
        var modifiers = [String]()
        if flags.contains(.maskShift) { modifiers.append("shift") }
        if flags.contains(.maskControl) { modifiers.append("control") }
        if flags.contains(.maskAlternate) { modifiers.append("alt") }
        if flags.contains(.maskCommand) { modifiers.append("win") }
        return modifiers
    }

    private func post(path: String, body: [String: Any]) {
        guard let url = URL(string: "http://\(targetHost):\(targetPort)\(path)") else { return }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.timeoutInterval = 1.5
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue(targetToken, forHTTPHeaderField: "X-Auth-Token")
        request.httpBody = try? JSONSerialization.data(withJSONObject: body)
        URLSession.shared.dataTask(with: request).resume()
    }

    private func showPermissionAlert() {
        DispatchQueue.main.async {
            let alert = NSAlert()
            alert.messageText = "BFS Remote precisa de permissao"
            alert.informativeText = "Adicione BFSRemote MenuBar.app em Ajustes do Sistema > Privacidade e Seguranca > Acessibilidade e Monitoramento de Entrada. Depois reinicie o menu BFS."
            alert.alertStyle = .warning
            alert.addButton(withTitle: "OK")
            alert.runModal()
        }
    }

    private static func keyName(for event: CGEvent) -> String? {
        let keyCode = event.getIntegerValueField(.keyboardEventKeycode)
        return keyMap[Int(keyCode)]
    }

    private static let keyMap: [Int: String] = [
        0x00: "a", 0x0B: "b", 0x08: "c", 0x02: "d",
        0x0E: "e", 0x03: "f", 0x05: "g", 0x04: "h",
        0x22: "i", 0x26: "j", 0x28: "k", 0x25: "l",
        0x2E: "m", 0x2D: "n", 0x1F: "o", 0x23: "p",
        0x0C: "q", 0x0F: "r", 0x01: "s", 0x11: "t",
        0x20: "u", 0x09: "v", 0x0D: "w", 0x07: "x",
        0x10: "y", 0x06: "z",
        0x12: "1", 0x13: "2", 0x14: "3", 0x15: "4", 0x17: "5",
        0x16: "6", 0x1A: "7", 0x1C: "8", 0x19: "9", 0x1D: "0",
        0x24: "enter",
        0x30: "tab",
        0x31: "space",
        0x33: "backspace",
        0x35: "escape",
        0x7B: "left",
        0x7C: "right",
        0x7D: "down",
        0x7E: "up",
        0x7A: "f1", 0x78: "f2", 0x63: "f3", 0x76: "f4",
        0x60: "f5", 0x61: "f6", 0x62: "f7", 0x64: "f8",
        0x65: "f9", 0x6D: "f10", 0x67: "f11", 0x6F: "f12",
    ]
}

final class AppDelegate: NSObject, NSApplicationDelegate {
    private var statusItem: NSStatusItem?
    private var remoteControlItem: NSMenuItem?
    private let remoteControl = RemoteControlBridge()
    private lazy var dashboardWindow = DashboardWindowController(loadInfo: loadPairingInfo)

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.accessory)
        remoteControl.onStateChanged = { [weak self] active in
            self?.updateRemoteControlState(active)
        }

        let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        item.button?.title = "BFS"
        item.button?.toolTip = "BFS Remote"
        item.menu = buildMenu()
        statusItem = item
    }

    private func buildMenu() -> NSMenu {
        let menu = NSMenu()

        menu.addItem(
            withTitle: "Abrir Painel BFS Remote",
            action: #selector(showPairing(_:)),
            keyEquivalent: ""
        )
        menu.addItem(
            withTitle: "Copiar connection string",
            action: #selector(copyConnection(_:)),
            keyEquivalent: ""
        )
        menu.addItem(
            withTitle: "Copiar token",
            action: #selector(copyToken(_:)),
            keyEquivalent: ""
        )
        menu.addItem(NSMenuItem.separator())
        let controlItem = NSMenuItem(
            title: "Controlar JARVIS",
            action: #selector(toggleRemoteControl(_:)),
            keyEquivalent: ""
        )
        menu.addItem(controlItem)
        remoteControlItem = controlItem
        menu.addItem(
            withTitle: "Parar controle remoto",
            action: #selector(stopRemoteControl(_:)),
            keyEquivalent: ""
        )
        menu.addItem(NSMenuItem.separator())
        menu.addItem(
            withTitle: "Sair do menu bar",
            action: #selector(quit(_:)),
            keyEquivalent: "q"
        )

        for item in menu.items {
            item.target = self
        }

        return menu
    }

    @objc private func showPairing(_ sender: Any?) {
        dashboardWindow.showWindowAndActivate()
    }

    @objc private func copyConnection(_ sender: Any?) {
        guard let info = loadPairingInfo() else { return }
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString(info.connectionString, forType: .string)
    }

    @objc private func copyToken(_ sender: Any?) {
        guard let info = loadPairingInfo() else { return }
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString(info.token, forType: .string)
    }

    @objc private func toggleRemoteControl(_ sender: Any?) {
        remoteControl.toggle()
    }

    @objc private func stopRemoteControl(_ sender: Any?) {
        remoteControl.stop()
    }

    private func updateRemoteControlState(_ active: Bool) {
        remoteControlItem?.title = active ? "Controlando JARVIS" : "Controlar JARVIS"
        remoteControlItem?.state = active ? .on : .off
        statusItem?.button?.title = active ? "BFS -> JARVIS" : "BFS"
    }

    @objc private func quit(_ sender: Any?) {
        remoteControl.stop()
        NSApp.terminate(nil)
    }

    private func loadPairingInfo() -> PairingInfo? {
        guard let config = readConfig() else { return nil }
        let machineName = Host.current().localizedName ?? ProcessInfo.processInfo.hostName
        return PairingInfo(
            machineName: machineName,
            host: localIPv4(),
            port: config.port,
            token: config.token,
            uploadDir: config.uploadDir)
    }

    private func readConfig() -> (token: String, port: Int, uploadDir: String)? {
        let url = FileManager.default.homeDirectoryForCurrentUser
            .appendingPathComponent("Library/Application Support/BFSRemoteAgent/config.json")

        guard
            let data = try? Data(contentsOf: url),
            let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
        else {
            return nil
        }

        let token = (json["Token"] as? String) ?? (json["token"] as? String) ?? ""
        let port =
            (json["Port"] as? Int) ??
            Int((json["Port"] as? String) ?? "") ??
            (json["port"] as? Int) ??
            Int((json["port"] as? String) ?? "") ??
            8787
        let uploadDir = (json["UploadDir"] as? String) ?? (json["uploadDir"] as? String) ?? (FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Downloads").path)

        guard !token.isEmpty else { return nil }
        return (token, port, uploadDir)
    }

    private func localIPv4() -> String {
        var addresses = [String]()
        var ifaddr: UnsafeMutablePointer<ifaddrs>?

        guard getifaddrs(&ifaddr) == 0, let first = ifaddr else {
            return "127.0.0.1"
        }

        defer { freeifaddrs(ifaddr) }

        for pointer in sequence(first: first, next: { $0.pointee.ifa_next }) {
            let interface = pointer.pointee
            let family = interface.ifa_addr.pointee.sa_family
            let flags = Int32(interface.ifa_flags)
            if family != UInt8(AF_INET) || (flags & IFF_LOOPBACK) == IFF_LOOPBACK {
                continue
            }

            var host = [CChar](repeating: 0, count: Int(NI_MAXHOST))
            let result = getnameinfo(
                interface.ifa_addr,
                socklen_t(interface.ifa_addr.pointee.sa_len),
                &host,
                socklen_t(host.count),
                nil,
                0,
                NI_NUMERICHOST)
            if result == 0 {
                addresses.append(String(cString: host))
            }
        }

        return addresses.first(where: { !$0.hasPrefix("127.") }) ?? "127.0.0.1"
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.run()
