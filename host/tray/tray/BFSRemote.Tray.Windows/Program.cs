using System.Drawing;
using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Text.Json;
using System.Windows.Forms;
using QRCoder;

ApplicationConfiguration.Initialize();
Application.Run(new TrayContext());

internal sealed record PairingInfo(
    string MachineName,
    string Host,
    int Port,
    string Token,
    string UploadDir)
{
    public string ConnectionString => $"bfsremote://{Token}@{Host}:{Port}";
    public string AndroidConnectionString => $"bfsremote://{Token}@10.0.2.2:{Port}";
    public string IosConnectionString => $"bfsremote://{Token}@127.0.0.1:{Port}";
}

internal sealed class MeshPeerItem
{
    public string? Id { get; set; }
    public string? Name { get; set; }
    public string? Platform { get; set; }
    public string? Host { get; set; }
    public int? Port { get; set; }
    public string? Token { get; set; }
    public string? LastSeenAt { get; set; }
    public bool? IsOnline { get; set; }
}

internal sealed class PeersApiResponse
{
    public List<MeshPeerItem>? Peers { get; set; }
}

internal sealed class DashboardForm : Form
{
    private readonly Func<PairingInfo?> _loadInfo;
    private PairingInfo? _currentInfo;
    private List<MeshPeerItem> _peers = new();

    // UI Elements
    private readonly Label _headerTitle;
    private readonly Label _headerSubtitle;
    private readonly TabControl _tabControl;

    // Devices Tab
    private readonly FlowLayoutPanel _devicesPanel;

    // Transfer Tab
    private readonly ComboBox _targetPeerCombo;
    private readonly Panel _dropZonePanel;
    private readonly ProgressBar _transferProgress;
    private readonly Label _transferStatusLabel;

    // Pairing Tab
    private readonly PictureBox _qrBox;
    private readonly TextBox _machineText;
    private readonly TextBox _addressText;
    private readonly TextBox _tokenText;
    private readonly TextBox _connectionText;
    private readonly TextBox _androidText;
    private readonly TextBox _iosText;
    private readonly Label _pairingStatusLabel;

    public DashboardForm(Func<PairingInfo?> loadInfo)
    {
        _loadInfo = loadInfo;

        Text = "BFS Remote — Central de Controle e Arquivos";
        StartPosition = FormStartPosition.CenterScreen;
        ClientSize = new Size(580, 720);
        MinimumSize = new Size(580, 720);
        BackColor = Color.FromArgb(245, 245, 247);
        Font = new Font("Segoe UI", 9.5f, FontStyle.Regular);

        var rootLayout = new TableLayoutPanel
        {
            Dock = DockStyle.Fill,
            Padding = new Padding(18),
            RowCount = 3,
            ColumnCount = 1,
        };
        rootLayout.RowStyles.Add(new RowStyle(SizeType.Absolute, 60));
        rootLayout.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        rootLayout.RowStyles.Add(new RowStyle(SizeType.AutoSize));

        // Header
        var headerPanel = new TableLayoutPanel
        {
            Dock = DockStyle.Fill,
            ColumnCount = 2,
            RowCount = 2,
            Margin = new Padding(0, 0, 0, 10),
        };
        headerPanel.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 70));
        headerPanel.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 30));

        _headerTitle = new Label
        {
            Text = "BFS Remote",
            Font = new Font("Segoe UI", 14f, FontStyle.Bold),
            AutoSize = true,
            ForeColor = Color.FromArgb(20, 20, 20),
        };
        _headerSubtitle = new Label
        {
            Text = "Carregando...",
            Font = new Font("Segoe UI", 9f),
            ForeColor = Color.FromArgb(100, 100, 100),
            AutoSize = true,
        };

        var openDownloadsBtn = MakeButton("📂 Abrir Downloads", (_, _) => OpenDownloadsFolder());
        openDownloadsBtn.Anchor = AnchorStyles.Right | AnchorStyles.Top;

        headerPanel.Controls.Add(_headerTitle, 0, 0);
        headerPanel.Controls.Add(_headerSubtitle, 0, 1);
        headerPanel.Controls.Add(openDownloadsBtn, 1, 0);
        headerPanel.SetRowSpan(openDownloadsBtn, 2);

        rootLayout.Controls.Add(headerPanel, 0, 0);

        // Tab Control
        _tabControl = new TabControl
        {
            Dock = DockStyle.Fill,
            Padding = new Point(12, 6),
        };

        // Tab 1: Dispositivos na Malha
        var devicesTab = new TabPage("🌐 Dispositivos na Malha")
        {
            Padding = new Padding(12),
            BackColor = Color.White,
        };
        var devicesLayout = new TableLayoutPanel
        {
            Dock = DockStyle.Fill,
            RowCount = 2,
            ColumnCount = 1,
        };
        devicesLayout.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        devicesLayout.RowStyles.Add(new RowStyle(SizeType.AutoSize));

        _devicesPanel = new FlowLayoutPanel
        {
            Dock = DockStyle.Fill,
            AutoScroll = true,
            FlowDirection = FlowDirection.TopDown,
            WrapContents = false,
        };
        devicesLayout.Controls.Add(_devicesPanel, 0, 0);

        var devicesButtonBar = new FlowLayoutPanel
        {
            Dock = DockStyle.Fill,
            FlowDirection = FlowDirection.LeftToRight,
            AutoSize = true,
            Margin = new Padding(0, 10, 0, 0),
        };
        devicesButtonBar.Controls.Add(MakeButton("🔄 Atualizar", (_, _) => RefreshInfo()));
        devicesButtonBar.Controls.Add(MakeButton("+ Adicionar Manualmente", (_, _) => PromptAddManualPeer()));
        devicesLayout.Controls.Add(devicesButtonBar, 0, 1);

        devicesTab.Controls.Add(devicesLayout);
        _tabControl.TabPages.Add(devicesTab);

        // Tab 2: Transferência (Drag & Drop)
        var transferTab = new TabPage("📁 Transferência (Drag & Drop)")
        {
            Padding = new Padding(16),
            BackColor = Color.White,
        };
        var transferLayout = new TableLayoutPanel
        {
            Dock = DockStyle.Fill,
            RowCount = 6,
            ColumnCount = 1,
        };
        transferLayout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        transferLayout.RowStyles.Add(new RowStyle(SizeType.Absolute, 38));
        transferLayout.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        transferLayout.RowStyles.Add(new RowStyle(SizeType.Absolute, 45));
        transferLayout.RowStyles.Add(new RowStyle(SizeType.Absolute, 26));
        transferLayout.RowStyles.Add(new RowStyle(SizeType.AutoSize));

        var targetLabel = new Label
        {
            Text = "ENVIAR ARQUIVO PARA:",
            Font = new Font("Segoe UI", 9f, FontStyle.Bold),
            ForeColor = Color.FromArgb(100, 100, 100),
            AutoSize = true,
            Margin = new Padding(0, 0, 0, 4),
        };
        _targetPeerCombo = new ComboBox
        {
            Dock = DockStyle.Fill,
            DropDownStyle = ComboBoxStyle.DropDownList,
            Font = new Font("Segoe UI", 10.5f),
        };

        // Drag Drop Zone Panel
        _dropZonePanel = new Panel
        {
            Dock = DockStyle.Fill,
            AllowDrop = true,
            BackColor = Color.FromArgb(248, 249, 250),
            Margin = new Padding(0, 10, 0, 10),
        };
        _dropZonePanel.Paint += (s, e) =>
        {
            using var pen = new Pen(Color.FromArgb(180, 180, 185), 2) { DashStyle = System.Drawing.Drawing2D.DashStyle.Dash };
            e.Graphics.DrawRectangle(pen, 2, 2, _dropZonePanel.Width - 5, _dropZonePanel.Height - 5);
        };
        _dropZonePanel.DragEnter += (s, e) =>
        {
            if (e.Data?.GetDataPresent(DataFormats.FileDrop) == true)
            {
                e.Effect = DragDropEffects.Copy;
                _dropZonePanel.BackColor = Color.FromArgb(235, 242, 255);
            }
        };
        _dropZonePanel.DragLeave += (s, e) =>
        {
            _dropZonePanel.BackColor = Color.FromArgb(248, 249, 250);
        };
        _dropZonePanel.DragDrop += (s, e) =>
        {
            _dropZonePanel.BackColor = Color.FromArgb(248, 249, 250);
            if (e.Data?.GetData(DataFormats.FileDrop) is string[] files && files.Length > 0)
            {
                UploadDroppedFiles(files);
            }
        };

        var dropTextPanel = new TableLayoutPanel
        {
            Dock = DockStyle.Fill,
            RowCount = 3,
            ColumnCount = 1,
            BackColor = Color.Transparent,
        };
        dropTextPanel.RowStyles.Add(new RowStyle(SizeType.Percent, 40));
        dropTextPanel.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        dropTextPanel.RowStyles.Add(new RowStyle(SizeType.AutoSize));

        var cloudIconLabel = new Label
        {
            Text = "☁️",
            Font = new Font("Segoe UI Emoji", 32f),
            TextAlign = ContentAlignment.BottomCenter,
            Dock = DockStyle.Fill,
        };
        var dropMainLabel = new Label
        {
            Text = "Arraste arquivos aqui",
            Font = new Font("Segoe UI", 12f, FontStyle.Bold),
            TextAlign = ContentAlignment.MiddleCenter,
            Dock = DockStyle.Fill,
        };
        var dropSubLabel = new Label
        {
            Text = "Solte arquivos do Explorer para enviar diretamente ao destino selecionado.",
            Font = new Font("Segoe UI", 9f),
            ForeColor = Color.FromArgb(120, 120, 120),
            TextAlign = ContentAlignment.TopCenter,
            Dock = DockStyle.Fill,
        };

        dropTextPanel.Controls.Add(cloudIconLabel, 0, 0);
        dropTextPanel.Controls.Add(dropMainLabel, 0, 1);
        dropTextPanel.Controls.Add(dropSubLabel, 0, 2);
        _dropZonePanel.Controls.Add(dropTextPanel);

        var pickFileBtn = MakeButton("📁 Escolher Arquivo do Windows...", (_, _) => PromptChooseFiles());
        pickFileBtn.Dock = DockStyle.Fill;

        _transferProgress = new ProgressBar
        {
            Dock = DockStyle.Fill,
            Style = ProgressBarStyle.Marquee,
            Visible = false,
        };

        _transferStatusLabel = new Label
        {
            Text = "Arraste arquivos ou clique no botão acima para transferir.",
            ForeColor = Color.FromArgb(100, 100, 100),
            TextAlign = ContentAlignment.MiddleCenter,
            Dock = DockStyle.Fill,
            AutoSize = true,
        };

        transferLayout.Controls.Add(targetLabel, 0, 0);
        transferLayout.Controls.Add(_targetPeerCombo, 0, 1);
        transferLayout.Controls.Add(_dropZonePanel, 0, 2);
        transferLayout.Controls.Add(pickFileBtn, 0, 3);
        transferLayout.Controls.Add(_transferProgress, 0, 4);
        transferLayout.Controls.Add(_transferStatusLabel, 0, 5);

        transferTab.Controls.Add(transferLayout);
        _tabControl.TabPages.Add(transferTab);

        // Tab 3: Pareamento & QR Code
        var pairingTab = new TabPage("🔑 Pareamento & QR Code")
        {
            Padding = new Padding(16),
            BackColor = Color.White,
        };
        var pairingLayout = new TableLayoutPanel
        {
            Dock = DockStyle.Fill,
            RowCount = 9,
            ColumnCount = 1,
            AutoScroll = true,
        };

        pairingLayout.Controls.Add(MakeSection("Maquina", _machineText = MakeReadOnlyTextBox(13f, true)));
        pairingLayout.Controls.Add(MakeSection("Endereco", _addressText = MakeReadOnlyTextBox()));
        _qrBox = new PictureBox
        {
            Size = new Size(220, 220),
            SizeMode = PictureBoxSizeMode.Zoom,
            BackColor = Color.White,
            Margin = new Padding(0, 4, 0, 6),
        };
        pairingLayout.Controls.Add(MakeSection("QR code", _qrBox));
        pairingLayout.Controls.Add(MakeSection("Token", _tokenText = MakeReadOnlyTextBox()));
        pairingLayout.Controls.Add(MakeSection("Connection string", _connectionText = MakeReadOnlyTextBox()));
        pairingLayout.Controls.Add(MakeSection("Android emulator", _androidText = MakeReadOnlyTextBox(10.5f)));
        pairingLayout.Controls.Add(MakeSection("iOS simulator", _iosText = MakeReadOnlyTextBox(10.5f)));

        var pairingButtons = new FlowLayoutPanel
        {
            Dock = DockStyle.Fill,
            FlowDirection = FlowDirection.LeftToRight,
            AutoSize = true,
            WrapContents = false,
        };
        pairingButtons.Controls.Add(MakeButton("Atualizar", (_, _) => RefreshInfo()));
        pairingButtons.Controls.Add(MakeButton("Copiar token", (_, _) => CopyText(_currentInfo?.Token, "Token copiado.")));
        pairingButtons.Controls.Add(MakeButton("Copiar string", (_, _) => CopyText(_currentInfo?.ConnectionString, "Connection string copiada.")));
        pairingLayout.Controls.Add(pairingButtons);

        _pairingStatusLabel = new Label
        {
            AutoSize = true,
            ForeColor = Color.FromArgb(100, 100, 100),
            Text = "Escaneie no celular ou copie a connection string.",
            Margin = new Padding(3, 8, 3, 3),
        };
        pairingLayout.Controls.Add(_pairingStatusLabel);

        pairingTab.Controls.Add(pairingLayout);
        _tabControl.TabPages.Add(pairingTab);

        rootLayout.Controls.Add(_tabControl, 0, 1);

        Controls.Add(rootLayout);
        FormClosing += OnFormClosing;

        RefreshInfo();
    }

    public void ShowPairing()
    {
        RefreshInfo();
        Show();
        WindowState = FormWindowState.Normal;
        Activate();
    }

    private void RefreshInfo()
    {
        var info = _loadInfo();
        _currentInfo = info;
        if (info is null)
        {
            _headerSubtitle.Text = "Agente local indisponível";
            _machineText.Text = "BFS Remote";
            _addressText.Text = "AgentConfig nao encontrado";
            _tokenText.Text = string.Empty;
            _connectionText.Text = string.Empty;
            _androidText.Text = string.Empty;
            _iosText.Text = string.Empty;
            _qrBox.Image?.Dispose();
            _qrBox.Image = null;
            _pairingStatusLabel.Text = "Nao foi possivel carregar o token do agente.";
            return;
        }

        _headerSubtitle.Text = $"🖥️ {info.MachineName} • {info.Host}:{info.Port} • 🟢 Ativo (Windows)";
        _machineText.Text = info.MachineName;
        _addressText.Text = $"{info.Host}:{info.Port}";
        _tokenText.Text = info.Token;
        _connectionText.Text = info.ConnectionString;
        _androidText.Text = info.AndroidConnectionString;
        _iosText.Text = info.IosConnectionString;
        _qrBox.Image?.Dispose();
        _qrBox.Image = CreateQrImage(info.ConnectionString);
        _pairingStatusLabel.Text = "Escaneie no celular ou copie a connection string.";

        FetchPeers();
    }

    private async void FetchPeers()
    {
        if (_currentInfo is null) return;
        try
        {
            using var client = new HttpClient { Timeout = TimeSpan.FromSeconds(3) };
            client.DefaultRequestHeaders.Add("X-Auth-Token", _currentInfo.Token);
            var json = await client.GetStringAsync($"http://127.0.0.1:{_currentInfo.Port}/api/peers");
            var response = JsonSerializer.Deserialize<PeersApiResponse>(json, new JsonSerializerOptions { PropertyNameCaseInsensitive = true });
            _peers = response?.Peers ?? new();
            UpdateDevicesList();
            UpdateTargetPopup();
        }
        catch
        {
            // best-effort
        }
    }

    private void UpdateDevicesList()
    {
        _devicesPanel.Controls.Clear();

        // Local Host Card
        if (_currentInfo is not null)
        {
            _devicesPanel.Controls.Add(MakeDeviceCard(
                icon: "🖥️",
                title: $"{_currentInfo.MachineName} (Este Windows)",
                subtitle: $"{_currentInfo.Host}:{_currentInfo.Port}",
                statusText: "🟢 Ativo (Local)",
                statusColor: Color.Green,
                onSend: null));
        }

        if (_peers.Count == 0)
        {
            var emptyLabel = new Label
            {
                Text = "Nenhum outro computador conectado na malha.\nAo conectar seu celular ao Windows e ao Mac, eles aparecerão aqui automaticamente!",
                Font = new Font("Segoe UI", 9.5f),
                ForeColor = Color.FromArgb(120, 120, 120),
                TextAlign = ContentAlignment.MiddleCenter,
                AutoSize = false,
                Size = new Size(500, 70),
                Margin = new Padding(0, 20, 0, 0),
            };
            _devicesPanel.Controls.Add(emptyLabel);
        }
        else
        {
            foreach (var peer in _peers)
            {
                var isOnline = peer.IsOnline ?? false;
                var icon = (peer.Platform?.ToLowerInvariant() == "mac") ? "💻" :
                           (peer.Platform?.ToLowerInvariant() == "windows") ? "🖥️" : "📱";

                var card = MakeDeviceCard(
                    icon: icon,
                    title: peer.Name ?? "Computador",
                    subtitle: $"{peer.Host}:{peer.Port ?? 8787}",
                    statusText: isOnline ? "🟢 Online" : "🔴 Offline",
                    statusColor: isOnline ? Color.Green : Color.Red,
                    onSend: () => PromptSendFileToPeer(peer.Host ?? "", peer.Port ?? 8787, peer.Token ?? "", peer.Name ?? "Computador"));

                _devicesPanel.Controls.Add(card);
            }
        }
    }

    private void UpdateTargetPopup()
    {
        _targetPeerCombo.Items.Clear();
        if (_peers.Count == 0)
        {
            _targetPeerCombo.Items.Add("Nenhum computador remoto disponível");
            _targetPeerCombo.SelectedIndex = 0;
            _targetPeerCombo.Enabled = false;
        }
        else
        {
            _targetPeerCombo.Enabled = true;
            foreach (var peer in _peers)
            {
                var icon = (peer.Platform?.ToLowerInvariant() == "mac") ? "💻" : "🖥️";
                _targetPeerCombo.Items.Add($"{icon} {peer.Name ?? "Dispositivo"} ({peer.Host}:{peer.Port ?? 8787})");
            }
            _targetPeerCombo.SelectedIndex = 0;
        }
    }

    private Control MakeDeviceCard(
        string icon,
        string title,
        string subtitle,
        string statusText,
        Color statusColor,
        Action? onSend)
    {
        var panel = new Panel
        {
            Size = new Size(510, 76),
            BackColor = Color.FromArgb(248, 249, 250),
            Margin = new Padding(0, 0, 0, 10),
            BorderStyle = BorderStyle.FixedSingle,
        };

        var iconLabel = new Label
        {
            Text = icon,
            Font = new Font("Segoe UI Emoji", 20f),
            Location = new Point(12, 16),
            Size = new Size(40, 40),
            TextAlign = ContentAlignment.MiddleCenter,
        };

        var titleLabel = new Label
        {
            Text = title,
            Font = new Font("Segoe UI", 10.5f, FontStyle.Bold),
            Location = new Point(60, 12),
            AutoSize = true,
        };

        var subLabel = new Label
        {
            Text = subtitle,
            Font = new Font("Segoe UI", 8.5f),
            ForeColor = Color.FromArgb(100, 100, 100),
            Location = new Point(60, 34),
            AutoSize = true,
        };

        var statusBadge = new Label
        {
            Text = statusText,
            Font = new Font("Segoe UI", 8.5f, FontStyle.Bold),
            ForeColor = statusColor,
            Location = new Point(60, 52),
            AutoSize = true,
        };

        panel.Controls.Add(iconLabel);
        panel.Controls.Add(titleLabel);
        panel.Controls.Add(subLabel);
        panel.Controls.Add(statusBadge);

        if (onSend is not null)
        {
            var sendBtn = MakeButton("📤 Enviar Arquivo", (_, _) => onSend());
            sendBtn.Location = new Point(360, 20);
            sendBtn.Size = new Size(130, 36);
            panel.Controls.Add(sendBtn);
        }

        return panel;
    }

    private void PromptSendFileToPeer(string host, int port, string token, string peerName)
    {
        using var dialog = new OpenFileDialog
        {
            Multiselect = true,
            Title = $"Selecione arquivos para enviar para {peerName}",
        };

        if (dialog.ShowDialog() == DialogResult.OK)
        {
            UploadFilesToTarget(dialog.FileNames, host, port, token, peerName);
        }
    }

    private void PromptChooseFiles()
    {
        var peer = GetSelectedPeer();
        if (peer is null)
        {
            MessageBox.Show("Selecione um computador de destino antes de enviar.", "BFS Remote", MessageBoxButtons.OK, MessageBoxIcon.Information);
            return;
        }

        PromptSendFileToPeer(peer.Host ?? "", peer.Port ?? 8787, peer.Token ?? "", peer.Name ?? "Destino");
    }

    private void UploadDroppedFiles(string[] files)
    {
        var peer = GetSelectedPeer();
        if (peer is null)
        {
            MessageBox.Show("Selecione um computador de destino antes de enviar.", "BFS Remote", MessageBoxButtons.OK, MessageBoxIcon.Information);
            return;
        }

        UploadFilesToTarget(files, peer.Host ?? "", peer.Port ?? 8787, peer.Token ?? "", peer.Name ?? "Destino");
    }

    private MeshPeerItem? GetSelectedPeer()
    {
        int idx = _targetPeerCombo.SelectedIndex;
        if (idx >= 0 && idx < _peers.Count)
        {
            return _peers[idx];
        }
        return null;
    }

    private async void UploadFilesToTarget(string[] files, string host, int port, string token, string peerName)
    {
        _transferProgress.Visible = true;
        foreach (var file in files)
        {
            string fileName = Path.GetFileName(file);
            _transferStatusLabel.Text = $"Enviando '{fileName}' para {peerName}...";

            try
            {
                using var client = new HttpClient { Timeout = TimeSpan.FromMinutes(5) };
                client.DefaultRequestHeaders.Add("X-Auth-Token", token);

                using var form = new MultipartFormDataContent();
                await using var stream = File.OpenRead(file);
                using var streamContent = new StreamContent(stream);
                form.Add(streamContent, "file", fileName);
                form.Add(new StringContent(fileName), "fileName");

                var res = await client.PostAsync($"http://{host}:{port}/api/files/upload", form);
                if (res.IsSuccessStatusCode)
                {
                    _transferStatusLabel.Text = $"✅ '{fileName}' enviado com sucesso para {peerName}!";
                }
                else
                {
                    _transferStatusLabel.Text = $"❌ Falha ao enviar '{fileName}' (HTTP {res.StatusCode}).";
                }
            }
            catch (Exception ex)
            {
                _transferStatusLabel.Text = $"❌ Erro de envio: {ex.Message}";
            }
        }
        _transferProgress.Visible = false;
    }

    private void OpenDownloadsFolder()
    {
        if (_currentInfo is not null && Directory.Exists(_currentInfo.UploadDir))
        {
            Process.Start(new ProcessStartInfo
            {
                FileName = _currentInfo.UploadDir,
                UseShellExecute = true,
            });
        }
    }

    private void PromptAddManualPeer()
    {
        using var form = new Form
        {
            Text = "Parear Novo Computador na Rede",
            Size = new Size(380, 260),
            StartPosition = FormStartPosition.CenterParent,
            FormBorderStyle = FormBorderStyle.FixedDialog,
            MaximizeBox = false,
            MinimizeBox = false,
        };

        var layout = new TableLayoutPanel { Dock = DockStyle.Fill, Padding = new Padding(12), RowCount = 5, ColumnCount = 2 };
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 70));
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));

        var nameBox = new TextBox { Text = "MacBook Pro", Dock = DockStyle.Fill };
        var ipBox = new TextBox { Text = "192.168.0.", Dock = DockStyle.Fill };
        var portBox = new TextBox { Text = "8787", Dock = DockStyle.Fill };
        var tokenBox = new TextBox { Dock = DockStyle.Fill };

        layout.Controls.Add(new Label { Text = "Nome:", AutoSize = true }, 0, 0);
        layout.Controls.Add(nameBox, 1, 0);
        layout.Controls.Add(new Label { Text = "IP:", AutoSize = true }, 0, 1);
        layout.Controls.Add(ipBox, 1, 1);
        layout.Controls.Add(new Label { Text = "Porta:", AutoSize = true }, 0, 2);
        layout.Controls.Add(portBox, 1, 2);
        layout.Controls.Add(new Label { Text = "Token:", AutoSize = true }, 0, 3);
        layout.Controls.Add(tokenBox, 1, 3);

        var okBtn = new Button { Text = "Adicionar", DialogResult = DialogResult.OK, Anchor = AnchorStyles.Right };
        layout.Controls.Add(okBtn, 1, 4);
        form.Controls.Add(layout);

        if (form.ShowDialog(this) == DialogResult.OK)
        {
            string host = ipBox.Text.Trim();
            string token = tokenBox.Text.Trim();
            int port = int.TryParse(portBox.Text, out int p) ? p : 8787;
            string name = nameBox.Text.Trim();

            if (!string.IsNullOrEmpty(host) && !string.IsNullOrEmpty(token) && _currentInfo is not null)
            {
                Task.Run(async () =>
                {
                    try
                    {
                        using var client = new HttpClient();
                        client.DefaultRequestHeaders.Add("X-Auth-Token", _currentInfo.Token);
                        var data = new[] { new { Id = token, Name = name, Platform = "mac", Host = host, Port = port, Token = token } };
                        var content = new StringContent(JsonSerializer.Serialize(data), System.Text.Encoding.UTF8, "application/json");
                        await client.PostAsync($"http://127.0.0.1:{_currentInfo.Port}/api/peers/sync", content);
                        Invoke(RefreshInfo);
                    }
                    catch { }
                });
            }
        }
    }

    private void CopyText(string? text, string status)
    {
        if (string.IsNullOrWhiteSpace(text)) return;
        try
        {
            Clipboard.SetText(text);
            _pairingStatusLabel.Text = status;
        }
        catch
        {
            _pairingStatusLabel.Text = "Nao foi possivel copiar agora.";
        }
    }

    private static Image CreateQrImage(string payload)
    {
        using var generator = new QRCodeGenerator();
        using var data = generator.CreateQrCode(payload, QRCodeGenerator.ECCLevel.M);
        using var qr = new QRCode(data);
        return new Bitmap(qr.GetGraphic(8));
    }

    private static Control MakeSection(string title, Control control)
    {
        var panel = new TableLayoutPanel
        {
            Dock = DockStyle.Fill,
            AutoSize = true,
            RowCount = 2,
            ColumnCount = 1,
            Margin = new Padding(0, 0, 0, 8),
        };
        panel.Controls.Add(new Label
        {
            Text = title.ToUpperInvariant(),
            AutoSize = true,
            ForeColor = Color.FromArgb(100, 100, 100),
            Font = new Font("Segoe UI", 8.5f, FontStyle.Bold),
            Margin = new Padding(0, 0, 0, 3),
        });
        control.Dock = DockStyle.Fill;
        panel.Controls.Add(control);
        return panel;
    }

    private static TextBox MakeReadOnlyTextBox(float size = 11.5f, bool bold = false)
    {
        return new TextBox
        {
            ReadOnly = true,
            Multiline = true,
            BorderStyle = BorderStyle.FixedSingle,
            BackColor = Color.White,
            Font = new Font("Segoe UI", size, bold ? FontStyle.Bold : FontStyle.Regular),
            Height = size >= 13f ? 26 : 42,
        };
    }

    private static Button MakeButton(string text, EventHandler onClick)
    {
        var button = new Button
        {
            Text = text,
            AutoSize = true,
            Padding = new Padding(8, 4, 8, 4),
            Margin = new Padding(0, 0, 8, 0),
            Cursor = Cursors.Hand,
        };
        button.Click += onClick;
        return button;
    }

    private void OnFormClosing(object? sender, FormClosingEventArgs e)
    {
        if (e.CloseReason == CloseReason.UserClosing)
        {
            e.Cancel = true;
            Hide();
        }
    }
}

internal sealed class TrayContext : ApplicationContext
{
    private readonly NotifyIcon _notifyIcon;
    private DashboardForm? _dashboardForm;
    private Process? _ownedAgentProcess;

    public TrayContext()
    {
        EnsureAgentRunning();

        var menu = new ContextMenuStrip();
        menu.Items.Add("Abrir Painel BFS Remote", null, (_, _) => ShowDashboard());
        menu.Items.Add("Copiar connection string", null, (_, _) => CopyConnectionString());
        menu.Items.Add("Copiar token", null, (_, _) => CopyToken());
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("Sair", null, (_, _) => ExitThread());

        _notifyIcon = new NotifyIcon
        {
            ContextMenuStrip = menu,
            Icon = SystemIcons.Application,
            Text = "BFS Remote",
            Visible = true,
        };

        _notifyIcon.DoubleClick += (_, _) => ShowDashboard();
        _notifyIcon.ShowBalloonTip(
            2500,
            "BFS Remote",
            "Clique para abrir a Central de Controle e Arquivos.",
            ToolTipIcon.Info);
    }

    protected override void ExitThreadCore()
    {
        StopOwnedAgent();
        _notifyIcon.Visible = false;
        _notifyIcon.Dispose();
        base.ExitThreadCore();
    }

    private void ShowDashboard()
    {
        EnsureAgentRunning();
        _dashboardForm ??= new DashboardForm(LoadPairingInfo);
        _dashboardForm.ShowPairing();
    }

    private void CopyConnectionString()
    {
        try
        {
            EnsureAgentRunning();
            var info = LoadPairingInfo();
            if (info is not null)
            {
                Clipboard.SetText(info.ConnectionString);
            }
        }
        catch { }
    }

    private void CopyToken()
    {
        try
        {
            EnsureAgentRunning();
            var info = LoadPairingInfo();
            if (info is not null)
            {
                Clipboard.SetText(info.Token);
            }
        }
        catch { }
    }

    private void EnsureAgentRunning()
    {
        if (_ownedAgentProcess is { HasExited: false }) return;
        if (Process.GetProcessesByName("BFSRemote.Host").Length > 0) return;

        string? executablePath = ResolveAgentExecutablePath();
        if (string.IsNullOrWhiteSpace(executablePath)) return;

        var startInfo = new ProcessStartInfo
        {
            FileName = executablePath,
            WorkingDirectory = Path.GetDirectoryName(executablePath) ?? AppContext.BaseDirectory,
            UseShellExecute = false,
            CreateNoWindow = true,
            WindowStyle = ProcessWindowStyle.Hidden,
        };

        _ownedAgentProcess = Process.Start(startInfo);
    }

    private void StopOwnedAgent()
    {
        if (_ownedAgentProcess is null) return;
        try
        {
            if (!_ownedAgentProcess.HasExited)
            {
                _ownedAgentProcess.Kill(true);
                _ownedAgentProcess.WaitForExit(5000);
            }
        }
        catch { }
        finally
        {
            _ownedAgentProcess.Dispose();
            _ownedAgentProcess = null;
        }
    }

    private static string? ResolveAgentExecutablePath()
    {
        string baseDirectory = Path.GetFullPath(AppContext.BaseDirectory);
        string runtimeDirectory = new DirectoryInfo(
            baseDirectory.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar)).Name;

        foreach (string ancestor in EnumerateAncestors(baseDirectory))
        {
            string[] candidates =
            [
                Path.Combine(ancestor, "BFSRemote.Host.exe"),
                Path.Combine(ancestor, "agent", "BFSRemote.Host.exe"),
                Path.Combine(ancestor, "agent", runtimeDirectory, "BFSRemote.Host.exe"),
            ];

            foreach (string candidate in candidates)
            {
                if (File.Exists(candidate)) return candidate;
            }
        }

        return null;
    }

    private static IEnumerable<string> EnumerateAncestors(string path)
    {
        DirectoryInfo? current = new DirectoryInfo(path);
        while (current is not null)
        {
            yield return current.FullName;
            current = current.Parent;
        }
    }

    private static PairingInfo? LoadPairingInfo()
    {
        var path = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
            "BFSRemoteAgent",
            "config.json");

        if (!File.Exists(path)) return null;

        try
        {
            using var document = JsonDocument.Parse(File.ReadAllText(path));
            var root = document.RootElement;
            var token =
                root.TryGetProperty("Token", out var tokenValue) ? tokenValue.GetString() :
                root.TryGetProperty("token", out tokenValue) ? tokenValue.GetString() :
                string.Empty;

            var port =
                root.TryGetProperty("Port", out var portValue) && portValue.TryGetInt32(out var intPort) ? intPort :
                root.TryGetProperty("port", out portValue) && portValue.TryGetInt32(out intPort) ? intPort :
                8787;

            var uploadDir =
                root.TryGetProperty("UploadDir", out var dirValue) ? dirValue.GetString() :
                root.TryGetProperty("uploadDir", out dirValue) ? dirValue.GetString() :
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads");

            if (string.IsNullOrWhiteSpace(token)) return null;

            return new PairingInfo(
                MachineName: Environment.MachineName,
                Host: GetLocalIPv4(),
                Port: port,
                Token: token,
                UploadDir: uploadDir ?? string.Empty);
        }
        catch
        {
            return null;
        }
    }

    private static string GetLocalIPv4()
    {
        try
        {
            using var socket = new Socket(AddressFamily.InterNetwork, SocketType.Dgram, ProtocolType.Udp);
            socket.Connect("8.8.8.8", 65530);
            if (socket.LocalEndPoint is IPEndPoint endpoint)
            {
                return endpoint.Address.ToString();
            }
        }
        catch { }

        try
        {
            foreach (var ip in Dns.GetHostEntry(Dns.GetHostName()).AddressList)
            {
                if (ip.AddressFamily == AddressFamily.InterNetwork && !IPAddress.IsLoopback(ip))
                {
                    return ip.ToString();
                }
            }
        }
        catch { }

        return "127.0.0.1";
    }
}