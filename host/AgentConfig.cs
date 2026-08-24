using System.Text.Json;

namespace BFSRemote.Host;

public sealed class MeshPeer
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public string Platform { get; set; } = "";
    public string Host { get; set; } = "";
    public int Port { get; set; } = 8787;
    public string Token { get; set; } = "";
    public string LastSeenAt { get; set; } = "";
}

/// <summary>
/// Runtime configuration persisted to disk so the upload folder, token,
/// and paired mesh peers survive restarts.
/// </summary>
public sealed class AgentConfig
{
    public string Token { get; set; } = "";
    public int Port { get; set; } = 8787;
    public string UploadDir { get; set; } = "";
    public List<MeshPeer> Peers { get; set; } = new();


    private static readonly string ConfigPath = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
        "BFSRemoteAgent",
        "config.json");

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        WriteIndented = true,
    };

    public static AgentConfig Load()
    {
        AgentConfig config;
        try
        {
            if (File.Exists(ConfigPath))
            {
                string json = File.ReadAllText(ConfigPath);
                config = JsonSerializer.Deserialize<AgentConfig>(json) ?? new AgentConfig();
            }
            else
            {
                config = new AgentConfig();
            }
        }
        catch
        {
            config = new AgentConfig();
        }

        if (string.IsNullOrWhiteSpace(config.Token))
        {
            config.Token = Guid.NewGuid().ToString("N");
        }
        if (string.IsNullOrWhiteSpace(config.UploadDir))
        {
            config.UploadDir = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile) is { } home
                ? Path.Combine(home, "Downloads")
                : Directory.GetCurrentDirectory();
        }

        config.Save();
        return config;
    }

    public void Save()
    {
        try
        {
            string dir = Path.GetDirectoryName(ConfigPath)!;
            Directory.CreateDirectory(dir);
            File.WriteAllText(ConfigPath, JsonSerializer.Serialize(this, JsonOptions));
        }
        catch
        {
            // Persisting config is best-effort.
        }
    }
}
