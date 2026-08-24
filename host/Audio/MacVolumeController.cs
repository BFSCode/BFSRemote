using System.Diagnostics;
using System.Runtime.Versioning;

namespace BFSRemote.Host.Audio;

/// <summary>
/// macOS volume controller backed by AppleScript (osascript).
/// </summary>
[SupportedOSPlatform("macos")]
public sealed class MacVolumeController : IVolumeController
{
    public VolumeState Get()
    {
        string output = Run("output volume of (get volume settings)");
        string muted = Run("output muted of (get volume settings)");
        int vol = int.TryParse(output.Trim(), out int v) ? v : 0;
        bool isMuted = muted.Trim().Equals("true", StringComparison.OrdinalIgnoreCase);
        return new VolumeState(vol, isMuted);
    }

    public VolumeState Set(int volume)
    {
        int clamped = Math.Clamp(volume, 0, 100);
        Run($"set volume output volume {clamped}");
        return Get();
    }

    public VolumeState ToggleMute()
    {
        VolumeState current = Get();
        Run($"set volume {(current.Muted ? "without" : "with")} output muted");
        return Get();
    }

    private static string Run(string script)
    {
        var psi = new ProcessStartInfo
        {
            FileName = "osascript",
            ArgumentList = { "-e", script },
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
        };
        using var proc = Process.Start(psi);
        if (proc is null) return string.Empty;
        string output = proc.StandardOutput.ReadToEnd();
        proc.WaitForExit(3000);
        return output;
    }
}
