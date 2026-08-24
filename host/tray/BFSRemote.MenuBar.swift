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

private final class PairingWindowController: NSWindowController {
    private let loadInfo: () -> PairingInfo?
    private let qrImageView = NSImageView()
    private let machineField = PairingWindowController.makeValueField(fontSize: 15, bold: true)
    private let addressField = PairingWindowController.makeValueField(fontSize: 13)
    private let tokenField = PairingWindowController.makeValueField(fontSize: 13)
    private let connectionField = PairingWindowController.makeValueField(fontSize: 13)
    private let androidField = PairingWindowController.makeValueField(fontSize: 12)
    private let iosField = PairingWindowController.makeValueField(fontSize: 12)
    private let statusField = PairingWindowController.makeLabel(fontSize: 12, color: .secondaryLabelColor)
    private var currentInfo: PairingInfo?

    init(loadInfo: @escaping () -> PairingInfo?) {
        self.loadInfo = loadInfo
        super.init(window: nil)
        self.window = buildWindow()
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

    @objc private func refresh(_ sender: Any?) {
        guard let info = loadInfo() else {
            statusField.stringValue = "Nao foi possivel carregar o token do agente."
            qrImageView.image = nil
            machineField.stringValue = "BFS Remote"
            addressField.stringValue = "AgentConfig nao encontrado"
            tokenField.stringValue = ""
            connectionField.stringValue = ""
            androidField.stringValue = ""
            iosField.stringValue = ""
            currentInfo = nil
            return
        }

        currentInfo = info
        machineField.stringValue = info.machineName
        addressField.stringValue = "\(info.host):\(info.port)"
        tokenField.stringValue = info.token
        connectionField.stringValue = info.connectionString
        androidField.stringValue = info.androidConnectionString
        iosField.stringValue = info.iosConnectionString
        qrImageView.image = makeQrImage(from: info.connectionString)
        statusField.stringValue = "Escaneie este QR no celular ou copie a connection string."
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
        statusField.stringValue = status
    }

    private func buildWindow() -> NSWindow {
        let window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 500, height: 700),
            styleMask: [.titled, .closable, .miniaturizable],
            backing: .buffered,
            defer: false)
        window.title = "BFS Remote"
        window.isReleasedWhenClosed = false
        window.center()

        let contentView = NSView()
        contentView.translatesAutoresizingMaskIntoConstraints = false
        window.contentView = contentView

        qrImageView.translatesAutoresizingMaskIntoConstraints = false
        qrImageView.imageScaling = .scaleProportionallyUpOrDown
        qrImageView.wantsLayer = true
        qrImageView.layer?.backgroundColor = NSColor.white.cgColor
        qrImageView.layer?.cornerRadius = 16

        let refreshButton = PairingWindowController.makeButton(title: "Atualizar", action: #selector(refresh(_:)))
        let copyTokenButton = PairingWindowController.makeButton(title: "Copiar token", action: #selector(copyToken(_:)))
        let copyConnectionButton = PairingWindowController.makeButton(title: "Copiar string", action: #selector(copyConnection(_:)))

        let buttons = NSStackView(views: [refreshButton, copyTokenButton, copyConnectionButton])
        buttons.translatesAutoresizingMaskIntoConstraints = false
        buttons.orientation = NSUserInterfaceLayoutOrientation.horizontal
        buttons.alignment = NSLayoutConstraint.Attribute.centerY
        buttons.distribution = NSStackView.Distribution.fillEqually
        buttons.spacing = 10

        let stack = NSStackView(views: [
            PairingWindowController.makeSection(title: "Maquina", valueView: machineField),
            PairingWindowController.makeSection(title: "Endereco", valueView: addressField),
            PairingWindowController.makeSection(title: "QR code", valueView: qrImageView),
            PairingWindowController.makeSection(title: "Token", valueView: tokenField),
            PairingWindowController.makeSection(title: "Connection string", valueView: connectionField),
            PairingWindowController.makeSection(title: "Android emulator", valueView: androidField),
            PairingWindowController.makeSection(title: "iOS simulator", valueView: iosField),
        ])
        stack.translatesAutoresizingMaskIntoConstraints = false
        stack.orientation = .vertical
        stack.alignment = .leading
        stack.spacing = 14

        statusField.translatesAutoresizingMaskIntoConstraints = false
        statusField.alignment = .center

        contentView.addSubview(stack)
        contentView.addSubview(buttons)
        contentView.addSubview(statusField)

        NSLayoutConstraint.activate([
            stack.topAnchor.constraint(equalTo: contentView.topAnchor, constant: 20),
            stack.leadingAnchor.constraint(equalTo: contentView.leadingAnchor, constant: 20),
            stack.trailingAnchor.constraint(equalTo: contentView.trailingAnchor, constant: -20),

            qrImageView.widthAnchor.constraint(equalToConstant: 260),
            qrImageView.heightAnchor.constraint(equalToConstant: 260),

            buttons.topAnchor.constraint(equalTo: stack.bottomAnchor, constant: 16),
            buttons.leadingAnchor.constraint(equalTo: contentView.leadingAnchor, constant: 20),
            buttons.trailingAnchor.constraint(equalTo: contentView.trailingAnchor, constant: -20),

            statusField.topAnchor.constraint(equalTo: buttons.bottomAnchor, constant: 12),
            statusField.leadingAnchor.constraint(equalTo: contentView.leadingAnchor, constant: 20),
            statusField.trailingAnchor.constraint(equalTo: contentView.trailingAnchor, constant: -20),
            statusField.bottomAnchor.constraint(equalTo: contentView.bottomAnchor, constant: -20),
        ])

        return window
    }

    private func makeQrImage(from text: String) -> NSImage? {
        let data = Data(text.utf8)
        let filter = CIFilter.qrCodeGenerator()
        filter.message = data
        filter.correctionLevel = "M"
        guard let output = filter.outputImage else { return nil }
        let scaled = output.transformed(by: CGAffineTransform(scaleX: 10, y: 10))
        let rep = NSCIImageRep(ciImage: scaled)
        let image = NSImage(size: rep.size)
        image.addRepresentation(rep)
        return image
    }

    private static func makeButton(title: String, action: Selector) -> NSButton {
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
        stack.spacing = 6
        return stack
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
    private lazy var pairingWindow = PairingWindowController(loadInfo: loadPairingInfo)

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
            withTitle: "Mostrar pareamento",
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
        pairingWindow.showWindowAndActivate()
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
            token: config.token)
    }

    private func readConfig() -> (token: String, port: Int)? {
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

        guard !token.isEmpty else { return nil }
        return (token, port)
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
