using System.Net;
using System.Net.Sockets;
using System.Net.NetworkInformation;
using System.Text;
using System.Text.Json;
using QRCoder;

namespace BFSRemote.Host;

/// <summary>
/// Builds the connection payload and renders it as a QR code, both as
/// ASCII art for the console and as a PNG for the HTTP endpoint.
/// </summary>
public static class ConnectionQr
{
    public record ConnectionPayload(string Host, int Port, string Token, string[]? Hosts = null);

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
    };

    private sealed record HostCandidate(string Address, int Score);

    /// <summary>
    /// Best-effort detection of the machine's LAN IPv4 addresses. On Windows,
    /// multiple adapters are common, so the QR payload carries fallbacks.
    /// </summary>
    public static IReadOnlyList<string> GetLocalIPv4Candidates()
    {
        var candidates = new List<HostCandidate>();

        void AddCandidate(string? address, int score)
        {
            if (string.IsNullOrWhiteSpace(address))
            {
                return;
            }

            if (IPAddress.TryParse(address, out IPAddress? ip) && IsUsableLanIPv4(ip))
            {
                candidates.Add(new HostCandidate(ip.ToString(), score));
            }
        }

        try
        {
            using var socket = new Socket(AddressFamily.InterNetwork, SocketType.Dgram, ProtocolType.Udp);
            socket.Connect("8.8.8.8", 65530);
            if (socket.LocalEndPoint is IPEndPoint endpoint)
            {
                AddCandidate(endpoint.Address.ToString(), 1_000);
            }
        }
        catch
        {
            // ignore and fall back below
        }

        try
        {
            foreach (NetworkInterface networkInterface in NetworkInterface.GetAllNetworkInterfaces())
            {
                if (networkInterface.OperationalStatus != OperationalStatus.Up)
                {
                    continue;
                }

                if (networkInterface.NetworkInterfaceType is NetworkInterfaceType.Loopback or NetworkInterfaceType.Tunnel)
                {
                    continue;
                }

                IPInterfaceProperties properties = networkInterface.GetIPProperties();
                bool hasGateway = properties.GatewayAddresses.Any(
                    gateway => gateway.Address.AddressFamily == AddressFamily.InterNetwork &&
                               !gateway.Address.Equals(IPAddress.Any) &&
                               !gateway.Address.Equals(IPAddress.None));

                int baseScore = ScoreInterface(networkInterface.NetworkInterfaceType, hasGateway);

                foreach (UnicastIPAddressInformation unicast in properties.UnicastAddresses)
                {
                    if (unicast.Address.AddressFamily != AddressFamily.InterNetwork)
                    {
                        continue;
                    }

                    AddCandidate(unicast.Address.ToString(), baseScore);
                }
            }
        }
        catch
        {
            // ignore
        }

        try
        {
            IPHostEntry host = Dns.GetHostEntry(Dns.GetHostName());
            foreach (IPAddress ip in host.AddressList)
            {
                AddCandidate(ip.ToString(), 100);
            }
        }
        catch
        {
            // ignore
        }

        string[] ordered = candidates
            .OrderByDescending(candidate => candidate.Score)
            .ThenBy(candidate => candidate.Address, StringComparer.Ordinal)
            .Select(candidate => candidate.Address)
            .Distinct(StringComparer.Ordinal)
            .ToArray();

        return ordered.Length > 0 ? ordered : new[] { "127.0.0.1" };
    }

    public static string GetLocalIPv4()
        => GetLocalIPv4Candidates().First();

    public static string BuildPayloadJson(string host, int port, string token, IEnumerable<string>? hosts = null)
    {
        string[]? hostList = hosts?
            .Where(value => !string.IsNullOrWhiteSpace(value))
            .Select(value => value.Trim())
            .Distinct(StringComparer.Ordinal)
            .ToArray();

        var payload = new ConnectionPayload(host, port, token, hostList is { Length: > 1 } ? hostList : null);
        return JsonSerializer.Serialize(payload, JsonOptions);
    }

    /// <summary>
    /// Builds a compact single-line connection string that can be copied and
    /// pasted into the app. Format: bfsremote://&lt;token&gt;@&lt;host&gt;:&lt;port&gt;
    /// </summary>
    public static string BuildConnectionString(string host, int port, string token)
        => $"bfsremote://{token}@{host}:{port}";

    private static bool IsUsableLanIPv4(IPAddress address)
    {
        if (address.AddressFamily != AddressFamily.InterNetwork || IPAddress.IsLoopback(address))
        {
            return false;
        }

        byte[] bytes = address.GetAddressBytes();

        if (bytes[0] == 10)
        {
            return true;
        }

        if (bytes[0] == 172 && bytes[1] >= 16 && bytes[1] <= 31)
        {
            return true;
        }

        if (bytes[0] == 192 && bytes[1] == 168)
        {
            return true;
        }

        return false;
    }

    private static int ScoreInterface(NetworkInterfaceType interfaceType, bool hasGateway)
    {
        int typeScore = interfaceType switch
        {
            NetworkInterfaceType.Wireless80211 => 900,
            NetworkInterfaceType.Ethernet => 850,
            NetworkInterfaceType.GigabitEthernet => 850,
            NetworkInterfaceType.FastEthernetFx => 800,
            NetworkInterfaceType.FastEthernetT => 800,
            _ => 500,
        };

        return typeScore + (hasGateway ? 100 : 0);
    }

    /// <summary>Renders the payload as an ASCII QR code suitable for a terminal.</summary>
    public static string RenderAsciiQr(string payload)
    {
        using var generator = new QRCodeGenerator();
        using QRCodeData data = generator.CreateQrCode(payload, QRCodeGenerator.ECCLevel.M);
        var ascii = new AsciiQRCode(data);
        // Two characters per module keeps the aspect ratio square in the terminal.
        return ascii.GetGraphic(1, drawQuietZones: true);
    }

    /// <summary>Renders the payload as a PNG image (served by the HTTP endpoint).</summary>
    public static byte[] RenderPng(string payload)
    {
        using var generator = new QRCodeGenerator();
        using QRCodeData data = generator.CreateQrCode(payload, QRCodeGenerator.ECCLevel.M);
        var png = new PngByteQRCode(data);
        return png.GetGraphic(10);
    }
}
