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
    string Token)
{
    public string ConnectionString => $"bfsremote://{Token}@{Host}:{Port}";
    public string AndroidConnectionString => $"bfsremote://{Token}@10.0.2.2:{Port}";
    public string IosConnectionString => $"bfsremote://{Token}@127.0.0.1:{Port}";
}

internal sealed class PairingForm : Form
{
    private readonly Func<PairingInfo?> _loadInfo;
    private readonly PictureBox _qrBox;
    private readonly TextBox _machineText;
    private readonly TextBox _addressText;
    private readonly TextBox _tokenText;
    private readonly TextBox _connectionText;
    private readonly TextBox _androidText;
    private readonly TextBox _iosText;
    private readonly Label _statusLabel;
    private PairingInfo? _currentInfo;

    public PairingForm(Func<PairingInfo?> loadInfo)
    {
        _loadInfo = loadInfo;

        Text = "BFS Remote";
        StartPosition = FormStartPosition.CenterScreen;
        ClientSize = new Size(520, 760);
        MinimumSize = new Size(520, 760);

        var layout = new TableLayoutPanel
        {
            Dock = DockStyle.Fill,
            Padding = new Padding(16),
            RowCount = 9,
            ColumnCount = 1,
            AutoSize = true,
        };

        layout.Controls.Add(MakeSection("Maquina", _machineText = MakeReadOnlyTextBox(14f, true)));
        layout.Controls.Add(MakeSection("Endereco", _addressText = MakeReadOnlyTextBox()));
        _qrBox = new PictureBox
        {
            Size = new Size(260, 260),
            SizeMode = PictureBoxSizeMode.Zoom,
            BackColor = Color.White,
            Margin = new Padding(0, 6, 0, 6),
        };
        layout.Controls.Add(MakeSection("QR code", _qrBox));
        layout.Controls.Add(MakeSection("Token", _tokenText = MakeReadOnlyTextBox()));
        layout.Controls.Add(MakeSection("Connection string", _connectionText = MakeReadOnlyTextBox()));
        layout.Controls.Add(MakeSection("Android emulator", _androidText = MakeReadOnlyTextBox(11f)));
        layout.Controls.Add(MakeSection("iOS simulator", _iosText = MakeReadOnlyTextBox(11f)));

        var buttons = new FlowLayoutPanel
        {
            Dock = DockStyle.Fill,
            FlowDirection = FlowDirection.LeftToRight,
            AutoSize = true,
            WrapContents = false,
        };

        buttons.Controls.Add(MakeButton("Atualizar", (_, _) => RefreshInfo()));
        buttons.Controls.Add(MakeButton("Copiar token", (_, _) => CopyText(_currentInfo?.Token, "Token copiado.")));
        buttons.Controls.Add(MakeButton("Copiar string", (_, _) => CopyText(_currentInfo?.ConnectionString, "Connection string copiada.")));
        layout.Controls.Add(buttons);

        _statusLabel = new Label
        {
            AutoSize = true,
            ForeColor = SystemColors.GrayText,
            Text = "Escaneie este QR no celular ou copie a connection string.",
            Margin = new Padding(3, 10, 3, 3),
        };
        layout.Controls.Add(_statusLabel);

        Controls.Add(layout);
        FormClosing += OnFormClosing;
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
            _machineText.Text = "BFS Remote";
            _addressText.Text = "AgentConfig nao encontrado";
            _tokenText.Text = string.Empty;
            _connectionText.Text = string.Empty;
            _androidText.Text = string.Empty;
            _iosText.Text = string.Empty;
            _qrBox.Image?.Dispose();
            _qrBox.Image = null;
            _statusLabel.Text = "Nao foi possivel carregar o token do agente.";
            return;
        }

        _machineText.Text = info.MachineName;
        _addressText.Text = $"{info.Host}:{info.Port}";
        _tokenText.Text = info.Token;
        _connectionText.Text = info.ConnectionString;
        _androidText.Text = info.AndroidConnectionString;
        _iosText.Text = info.IosConnectionString;
        _qrBox.Image?.Dispose();
        _qrBox.Image = CreateQrImage(info.ConnectionString);
        _statusLabel.Text = "Escaneie este QR no celular ou copie a connection string.";
    }

    private void CopyText(string? text, string status)
    {
        if (string.IsNullOrWhiteSpace(text))
        {
            return;
        }

        try
        {
            Clipboard.SetText(text);
            _statusLabel.Text = status;
        }
        catch
        {
            _statusLabel.Text = "Nao foi possivel copiar agora.";
        }
    }

    private static Image CreateQrImage(string payload)
    {
        using var generator = new QRCodeGenerator();
        using var data = generator.CreateQrCode(payload, QRCodeGenerator.ECCLevel.M);
        using var qr = new QRCode(data);
        return new Bitmap(qr.GetGraphic(10));
    }

    private static Control MakeSection(string title, Control control)
    {
        var panel = new TableLayoutPanel
        {
            Dock = DockStyle.Fill,
            AutoSize = true,
            RowCount = 2,
            ColumnCount = 1,
            Margin = new Padding(0, 0, 0, 10),
        };
        panel.Controls.Add(new Label
        {
            Text = title.ToUpperInvariant(),
            AutoSize = true,
            ForeColor = SystemColors.GrayText,
            Font = new Font(SystemFonts.DefaultFont.FontFamily, 9f, FontStyle.Bold),
            Margin = new Padding(0, 0, 0, 4),
        });
        control.Dock = DockStyle.Fill;
        panel.Controls.Add(control);
        return panel;
    }

    private static TextBox MakeReadOnlyTextBox(float size = 12f, bool bold = false)
    {
        return new TextBox
        {
            ReadOnly = true,
            Multiline = true,
            BorderStyle = BorderStyle.FixedSingle,
            BackColor = Color.White,
            Font = new Font(SystemFonts.DefaultFont.FontFamily, size, bold ? FontStyle.Bold : FontStyle.Regular),
            Height = size >= 14f ? 28 : 48,
        };
    }

    private static Button MakeButton(string text, EventHandler onClick)
    {
        var button = new Button
        {
            Text = text,
            AutoSize = true,
            Margin = new Padding(0, 0, 8, 0),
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
    private PairingForm? _pairingForm;
    private Process? _ownedAgentProcess;

    public TrayContext()
    {
        EnsureAgentRunning();

        var menu = new ContextMenuStrip();
        menu.Items.Add("Mostrar pareamento", null, (_, _) => ShowPairing());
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

        _notifyIcon.DoubleClick += (_, _) => ShowPairing();
        _notifyIcon.ShowBalloonTip(
            2500,
            "BFS Remote",
            "Clique para abrir o pareamento nativo do agente.",
            ToolTipIcon.Info);
    }

    protected override void ExitThreadCore()
    {
        StopOwnedAgent();
        _notifyIcon.Visible = false;
        _notifyIcon.Dispose();
        base.ExitThreadCore();
    }

    private void ShowPairing()
    {
        EnsureAgentRunning();
        _pairingForm ??= new PairingForm(LoadPairingInfo);
        _pairingForm.ShowPairing();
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
        catch
        {
            // Best-effort clipboard support.
        }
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
        catch
        {
            // Best-effort clipboard support.
        }
    }

    private void EnsureAgentRunning()
    {
        if (_ownedAgentProcess is { HasExited: false })
        {
            return;
        }

        if (Process.GetProcessesByName("BFSRemote.Host").Length > 0)
        {
            return;
        }

        string? executablePath = ResolveAgentExecutablePath();
        if (string.IsNullOrWhiteSpace(executablePath))
        {
            _notifyIcon.ShowBalloonTip(
                2500,
                "BFS Remote",
                "Nao foi possivel localizar o agente do BFS Remote.",
                ToolTipIcon.Warning);
            return;
        }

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
        if (_ownedAgentProcess is null)
        {
            return;
        }

        try
        {
            if (!_ownedAgentProcess.HasExited)
            {
                _ownedAgentProcess.Kill(true);
                _ownedAgentProcess.WaitForExit(5000);
            }
        }
        catch
        {
            // Best-effort shutdown.
        }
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
                if (File.Exists(candidate))
                {
                    return candidate;
                }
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

        if (!File.Exists(path))
        {
            return null;
        }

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

            if (string.IsNullOrWhiteSpace(token))
            {
                return null;
            }

            return new PairingInfo(
                MachineName: Environment.MachineName,
                Host: GetLocalIPv4(),
                Port: port,
                Token: token);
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
        catch
        {
            // ignore
        }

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
        catch
        {
            // ignore
        }

        return "127.0.0.1";
    }
}