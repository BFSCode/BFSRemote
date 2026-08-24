using System.Diagnostics;
using System.Net.NetworkInformation;
using Microsoft.Extensions.Hosting;

namespace BFSRemote.Host;

public sealed class MacSmbShareMounter : BackgroundService
{
    private const string Host = "192.168.18.26";
    private const int SmbPort = 445;
    private static readonly SmbShare[] Shares =
    [
        new("Downloads", $"smb://{Host}/Downloads"),
        new("BFSCode", $"smb://{Host}/BFSCode"),
    ];

    private readonly SemaphoreSlim reconnectLock = new(1, 1);
    private readonly ILogger<MacSmbShareMounter> logger;

    public MacSmbShareMounter(ILogger<MacSmbShareMounter> logger)
    {
        this.logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        NetworkChange.NetworkAvailabilityChanged += OnNetworkChanged;
        NetworkChange.NetworkAddressChanged += OnNetworkChanged;

        try
        {
            await Task.Delay(TimeSpan.FromSeconds(5), stoppingToken);
            await ReconnectAsync(stoppingToken);

            using PeriodicTimer timer = new(TimeSpan.FromSeconds(30));
            while (await timer.WaitForNextTickAsync(stoppingToken))
            {
                await ReconnectAsync(stoppingToken);
            }
        }
        catch (OperationCanceledException)
        {
        }
        finally
        {
            NetworkChange.NetworkAvailabilityChanged -= OnNetworkChanged;
            NetworkChange.NetworkAddressChanged -= OnNetworkChanged;
        }
    }

    private void OnNetworkChanged(object? sender, EventArgs args)
    {
        _ = Task.Run(async () =>
        {
            await Task.Delay(TimeSpan.FromSeconds(3));
            await ReconnectAsync(CancellationToken.None);
        });
    }

    private async Task ReconnectAsync(CancellationToken cancellationToken)
    {
        if (!await reconnectLock.WaitAsync(0, cancellationToken))
        {
            return;
        }

        try
        {
            if (!await WaitForSmbAsync(cancellationToken))
            {
                logger.LogInformation("SMB {Host}:{Port} ainda indisponivel.", Host, SmbPort);
                Console.WriteLine($"[SMB] {Host}:{SmbPort} ainda indisponivel.");
                return;
            }

            string mountOutput = await ReadMountsAsync(cancellationToken);
            foreach (SmbShare share in Shares)
            {
                if (IsShareMounted(mountOutput, share.Name))
                {
                    logger.LogInformation("Compartilhamento SMB {Share} ja esta montado.", share.Name);
                    Console.WriteLine($"[SMB] {share.Name} ja esta montado.");
                    continue;
                }

                logger.LogInformation("Montando compartilhamento SMB {Url}.", share.Url);
                Console.WriteLine($"[SMB] Montando {share.Url}.");
                await RunProcessAsync(
                    "/usr/bin/osascript",
                    cancellationToken,
                    "-e",
                    $"mount volume \"{share.Url}\"");
                await Task.Delay(TimeSpan.FromSeconds(2), cancellationToken);
                mountOutput = await ReadMountsAsync(cancellationToken);
            }
        }
        catch (OperationCanceledException)
        {
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Falha ao montar compartilhamentos SMB do Windows.");
            Console.WriteLine($"[SMB] Falha ao montar compartilhamentos: {ex.Message}");
        }
        finally
        {
            reconnectLock.Release();
        }
    }

    private static async Task<bool> WaitForSmbAsync(CancellationToken cancellationToken)
    {
        for (int attempt = 0; attempt < 12; attempt++)
        {
            cancellationToken.ThrowIfCancellationRequested();
            if (await CanConnectAsync(cancellationToken))
            {
                return true;
            }

            await Task.Delay(TimeSpan.FromSeconds(5), cancellationToken);
        }

        return false;
    }

    private static async Task<bool> CanConnectAsync(CancellationToken cancellationToken)
    {
        try
        {
            int exitCode = await RunProcessForExitCodeAsync(
                "/usr/bin/nc",
                cancellationToken,
                "-z",
                "-G",
                "2",
                Host,
                SmbPort.ToString());
            return exitCode == 0;
        }
        catch
        {
            return false;
        }
    }

    private static async Task<string> ReadMountsAsync(CancellationToken cancellationToken)
    {
        return await RunProcessAsync("/sbin/mount", cancellationToken);
    }

    private static bool IsShareMounted(string mountOutput, string shareName)
    {
        string lowerOutput = mountOutput.ToLowerInvariant();
        string lowerShare = shareName.ToLowerInvariant();

        return (lowerOutput.Contains($"//") &&
               lowerOutput.Contains($"@{Host}/{lowerShare}")) ||
               Directory.Exists($"/Volumes/{shareName}");
    }

    private static async Task<string> RunProcessAsync(
        string fileName,
        CancellationToken cancellationToken,
        params string[] arguments)
    {
        using Process process = new()
        {
            StartInfo = new ProcessStartInfo
            {
                FileName = fileName,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                UseShellExecute = false,
                CreateNoWindow = true,
            },
        };
        foreach (string argument in arguments)
        {
            process.StartInfo.ArgumentList.Add(argument);
        }

        process.Start();
        string output = await process.StandardOutput.ReadToEndAsync(cancellationToken);
        string error = await process.StandardError.ReadToEndAsync(cancellationToken);
        await process.WaitForExitAsync(cancellationToken);

        if (process.ExitCode != 0)
        {
            throw new InvalidOperationException($"{fileName} saiu com codigo {process.ExitCode}: {error}");
        }

        return output;
    }

    private static async Task<int> RunProcessForExitCodeAsync(
        string fileName,
        CancellationToken cancellationToken,
        params string[] arguments)
    {
        using Process process = new()
        {
            StartInfo = new ProcessStartInfo
            {
                FileName = fileName,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                UseShellExecute = false,
                CreateNoWindow = true,
            },
        };
        foreach (string argument in arguments)
        {
            process.StartInfo.ArgumentList.Add(argument);
        }

        process.Start();
        await process.WaitForExitAsync(cancellationToken);
        return process.ExitCode;
    }

    private sealed record SmbShare(string Name, string Url);
}
