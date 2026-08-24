using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using BFSRemote.Host;
using BFSRemote.Host.Audio;
using BFSRemote.Host.Input;
using Microsoft.AspNetCore.Http.Features;

var config = AgentConfig.Load();

// ----- Resolve platform-specific controllers -----
IInputController input;
IVolumeController volume;
string platform;

if (RuntimeInformation.IsOSPlatform(OSPlatform.OSX))
{
    input = new MacInputController();
    volume = new MacVolumeController();
    platform = "mac";
}
else if (RuntimeInformation.IsOSPlatform(OSPlatform.Windows))
{
    input = new WindowsInputController();
    volume = new WindowsVolumeController();
    platform = "windows";
}
else
{
    Console.Error.WriteLine("Sistema operacional não suportado (apenas macOS e Windows).");
    return;
}

int configuredPort = config.Port;
config.Port = PortResolver.Resolve(config.Port);
if (config.Port != configuredPort)
{
    config.Save();
    Console.WriteLine($"Porta {configuredPort} indisponivel; usando porta {config.Port}.");
}

const long MaxHostUpdateBytes = 500L * 1024 * 1024;

var builder = WebApplication.CreateBuilder(args);
builder.WebHost.ConfigureKestrel(o =>
{
    o.ListenAnyIP(config.Port);
    o.Limits.MaxRequestBodySize = MaxHostUpdateBytes;
});
builder.Services.Configure<FormOptions>(options =>
{
    options.MultipartBodyLengthLimit = MaxHostUpdateBytes;
});
builder.Services.AddSingleton(config);
builder.Services.AddSingleton(input);
builder.Services.AddSingleton(volume);
if (RuntimeInformation.IsOSPlatform(OSPlatform.OSX))
{
    builder.Services.AddHostedService<MacSmbShareMounter>();
}

var app = builder.Build();

string machineName = Environment.MachineName;

// ----- Auth middleware: every /api route except discovery/QR needs the token -----
app.Use(async (context, next) =>
{
    string path = context.Request.Path.Value ?? "";
    if (path.StartsWith("/api/discover", StringComparison.OrdinalIgnoreCase) ||
        path.StartsWith("/api/qr", StringComparison.OrdinalIgnoreCase))
    {
        await next();
        return;
    }

    if (path.StartsWith("/api/", StringComparison.OrdinalIgnoreCase))
    {
        string? token = context.Request.Headers["X-Auth-Token"];
        if (!string.Equals(token, config.Token, StringComparison.Ordinal))
        {
            context.Response.StatusCode = StatusCodes.Status401Unauthorized;
            await context.Response.WriteAsJsonAsync(new { error = "token inválido" });
            return;
        }
    }

    await next();
});

// ----- Discovery (unauthenticated, returns minimal info) -----
app.MapGet("/api/discover", () => Results.Json(new
{
    name = machineName,
    platform,
}));

// ----- Connection QR (unauthenticated PNG so the app can scan before pairing) -----
app.MapGet("/api/qr.png", (HttpContext ctx) =>
{
    IReadOnlyList<string> hosts = ConnectionQr.GetLocalIPv4Candidates();
    string host = hosts[0];
    string payload = ConnectionQr.BuildPayloadJson(host, config.Port, config.Token, hosts);
    byte[] png = ConnectionQr.RenderPng(payload);
    return Results.File(png, "image/png");
});

// ----- Info -----
app.MapGet("/api/info", () => Results.Json(new
{
    name = machineName,
    platform,
    version = "1.0.0",
    uploadDir = config.UploadDir,
}));

// ----- Mouse -----
app.MapPost("/api/mouse/move", (MoveRequest req) =>
{
    input.MoveBy(req.Dx, req.Dy);
    return Results.Ok();
});

app.MapPost("/api/mouse/click", (ClickRequest req) =>
{
    MouseButton button = req.Button?.ToLowerInvariant() switch
    {
        "right" => MouseButton.Right,
        "middle" => MouseButton.Middle,
        _ => MouseButton.Left,
    };
    input.Click(button, req.Double);
    return Results.Ok();
});

app.MapPost("/api/mouse/button", (ButtonRequest req) =>
{
    MouseButton button = req.Button?.ToLowerInvariant() switch
    {
        "right" => MouseButton.Right,
        "middle" => MouseButton.Middle,
        _ => MouseButton.Left,
    };
    input.SetButtonState(button, req.Down);
    return Results.Ok();
});

app.MapPost("/api/mouse/scroll", (MoveRequest req) =>
{
    input.Scroll(req.Dx, req.Dy);
    return Results.Ok();
});

app.MapPost("/api/mouse/workspace-switch", (MoveRequest req) =>
{
    Console.WriteLine($"[Gesto] Alternando área de trabalho: dx={req.Dx}, dy={req.Dy}");
    input.SwitchWorkspace(req.Dx, req.Dy);
    return Results.Ok();
});

// ----- Keyboard -----
app.MapPost("/api/keyboard/type", (TypeRequest req) =>
{
    if (!string.IsNullOrEmpty(req.Text)) input.TypeText(req.Text);
    return Results.Ok();
});

app.MapPost("/api/keyboard/key", (KeyRequest req) =>
{
    if (!string.IsNullOrEmpty(req.Key))
    {
        input.KeyTap(req.Key, req.Modifiers ?? Array.Empty<string>());
    }
    return Results.Ok();
});

// ----- Volume -----
app.MapGet("/api/volume", () =>
{
    VolumeState state = volume.Get();
    return Results.Json(new { volume = state.Volume, muted = state.Muted });
});

app.MapPost("/api/volume", (VolumeRequest req) =>
{
    VolumeState state = volume.Set(req.Volume);
    return Results.Json(new { volume = state.Volume, muted = state.Muted });
});

app.MapPost("/api/volume/mute", () =>
{
    VolumeState state = volume.ToggleMute();
    return Results.Json(new { volume = state.Volume, muted = state.Muted });
});

// ----- Settings -----
app.MapPost("/api/settings/upload-dir", (UploadDirRequest req) =>
{
    if (string.IsNullOrWhiteSpace(req.Path))
    {
        return Results.BadRequest(new { error = "caminho vazio" });
    }
    try
    {
        Directory.CreateDirectory(req.Path);
    }
    catch (Exception ex)
    {
        return Results.BadRequest(new { error = ex.Message });
    }
    config.UploadDir = req.Path;
    config.Save();
    return Results.Json(new
    {
        name = machineName,
        platform,
        version = "1.0.0",
        uploadDir = config.UploadDir,
    });
});

// ----- File upload -----
app.MapPost("/api/files/upload", async (HttpRequest request) =>
{
    if (!request.HasFormContentType)
    {
        return Results.BadRequest(new { error = "esperado multipart/form-data" });
    }

    IFormCollection form = await request.ReadFormAsync();
    IFormFile? file = form.Files["file"] ?? form.Files.FirstOrDefault();
    if (file is null)
    {
        return Results.BadRequest(new { error = "nenhum arquivo enviado" });
    }

    string requestedName = form["fileName"].FirstOrDefault() ?? file.FileName;
    // Prevent path traversal: keep only the file name component.
    string safeName = Path.GetFileName(requestedName);
    if (string.IsNullOrWhiteSpace(safeName))
    {
        safeName = $"upload_{DateTime.Now:yyyyMMdd_HHmmss}";
    }

    Directory.CreateDirectory(config.UploadDir);
    string destination = Path.Combine(config.UploadDir, safeName);

    // Ensure the resolved path stays inside the upload directory.
    string fullUpload = Path.GetFullPath(config.UploadDir);
    string fullDest = Path.GetFullPath(destination);
    if (!fullDest.StartsWith(fullUpload, StringComparison.Ordinal))
    {
        return Results.BadRequest(new { error = "caminho inválido" });
    }

    await using FileStream stream = File.Create(fullDest);
    await file.CopyToAsync(stream);

    return Results.Json(new { saved = safeName, path = fullDest });
});

// ----- File list -----
app.MapGet("/api/files/list", () =>
{
    try
    {
        Directory.CreateDirectory(config.UploadDir);
        var dirInfo = new DirectoryInfo(config.UploadDir);
        var files = dirInfo.EnumerateFileSystemInfos()
            .Select(f => new
            {
                name = f.Name,
                size = f is FileInfo fi ? fi.Length : 0,
                modifiedAt = f.LastWriteTimeUtc.ToString("o"),
                isDir = (f.Attributes & FileAttributes.Directory) == FileAttributes.Directory,
                extension = f.Extension
            })
            .OrderByDescending(f => f.modifiedAt)
            .ToList();

        return Results.Json(files);
    }
    catch (Exception ex)
    {
        return Results.BadRequest(new { error = ex.Message });
    }
});

// ----- File download -----
app.MapGet("/api/files/download", (string? name) =>
{
    if (string.IsNullOrWhiteSpace(name))
    {
        return Results.BadRequest(new { error = "nome de arquivo não informado" });
    }

    string safeName = Path.GetFileName(name);
    string destination = Path.Combine(config.UploadDir, safeName);
    string fullUpload = Path.GetFullPath(config.UploadDir);
    string fullDest = Path.GetFullPath(destination);

    if (!fullDest.StartsWith(fullUpload, StringComparison.Ordinal) || !File.Exists(fullDest))
    {
        return Results.NotFound(new { error = "arquivo não encontrado" });
    }

    return Results.File(fullDest, "application/octet-stream", fileDownloadName: safeName, enableRangeProcessing: true);
});

// ----- File delete -----
app.MapDelete("/api/files/delete", (string? name) =>
{
    if (string.IsNullOrWhiteSpace(name))
    {
        return Results.BadRequest(new { error = "nome de arquivo não informado" });
    }

    string safeName = Path.GetFileName(name);
    string destination = Path.Combine(config.UploadDir, safeName);
    string fullUpload = Path.GetFullPath(config.UploadDir);
    string fullDest = Path.GetFullPath(destination);

    if (!fullDest.StartsWith(fullUpload, StringComparison.Ordinal) || !File.Exists(fullDest))
    {
        return Results.NotFound(new { error = "arquivo não encontrado" });
    }

    try
    {
        File.Delete(fullDest);
        return Results.Ok(new { message = "arquivo removido", name = safeName });
    }
    catch (Exception ex)
    {
        return Results.BadRequest(new { error = ex.Message });
    }
});

// ----- Host self-update -----
// Accepts a zip file containing the new host binaries.  The zip is extracted
// next to the running executable, then a detached helper script (update.sh on
// macOS, update.bat on Windows) is started that waits for this process to exit,
// replaces the files, and restarts the host.
app.MapPost("/api/host/update", async (HttpRequest request) =>
{
    if (!request.HasFormContentType)
        return Results.BadRequest(new { error = "esperado multipart/form-data" });

    IFormCollection form = await request.ReadFormAsync();
    IFormFile? zipFile = form.Files["file"] ?? form.Files.FirstOrDefault();
    if (zipFile is null)
        return Results.BadRequest(new { error = "nenhum arquivo enviado" });

    if (!zipFile.FileName.EndsWith(".zip", StringComparison.OrdinalIgnoreCase))
        return Results.BadRequest(new { error = "apenas arquivos .zip são aceitos" });

    // Write zip to a temp staging directory
    string stagingDir = Path.Combine(Path.GetTempPath(), $"bfsremote_update_{Guid.NewGuid():N}");
    Directory.CreateDirectory(stagingDir);
    string zipPath = Path.Combine(stagingDir, "update.zip");

    await using (FileStream zs = File.Create(zipPath))
    {
        await zipFile.CopyToAsync(zs);
    }

    // Extract zip into staging directory
    try
    {
        System.IO.Compression.ZipFile.ExtractToDirectory(zipPath, stagingDir, overwriteFiles: true);
        File.Delete(zipPath);
    }
    catch (Exception ex)
    {
        return Results.BadRequest(new { error = $"falha ao extrair zip: {ex.Message}" });
    }

    // Determine the current executable directory
    string exeDir = AppContext.BaseDirectory.TrimEnd(Path.DirectorySeparatorChar);
    string pid = Environment.ProcessId.ToString();

    if (RuntimeInformation.IsOSPlatform(OSPlatform.OSX) ||
        RuntimeInformation.IsOSPlatform(OSPlatform.Linux))
    {
        // Write a shell script that waits for this process to exit, copies files, restarts.
        string scriptPath = Path.Combine(stagingDir, "update.sh");
        string exeName = System.Diagnostics.Process.GetCurrentProcess().MainModule?.FileName
                         ?? Path.Combine(exeDir, "BFSRemote.Host");
        string scriptContent = $"""
#!/bin/bash
echo "[BFS Update] Aguardando processo {pid} encerrar..."
while kill -0 {pid} 2>/dev/null; do sleep 0.5; done
echo "[BFS Update] Copiando arquivos de '{stagingDir}' para '{exeDir}'..."
cp -rf "{stagingDir}/." "{exeDir}/"
echo "[BFS Update] Reiniciando host..."
rm -- "$0"
exec "{exeName}"
""";
        File.WriteAllText(scriptPath, scriptContent);
        System.Diagnostics.Process.Start("chmod", $"+x \"{scriptPath}\"")?.WaitForExit(1000);
        System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo
        {
            FileName = "/bin/bash",
            Arguments = $"\"{scriptPath}\"",
            UseShellExecute = false,
            CreateNoWindow = true,
        });
    }
    else if (RuntimeInformation.IsOSPlatform(OSPlatform.Windows))
    {
        string scriptPath = Path.Combine(stagingDir, "update.bat");
        string exeName = System.Diagnostics.Process.GetCurrentProcess().MainModule?.FileName
                         ?? Path.Combine(exeDir, "BFSRemote.Host.exe");
        string scriptContent = $"""
@echo off
echo [BFS Update] Aguardando processo {pid} encerrar...
:wait
tasklist /FI "PID eq {pid}" 2>NUL | find "{pid}" >NUL
if not errorlevel 1 (timeout /t 1 /nobreak >NUL & goto wait)
echo [BFS Update] Copiando arquivos...
xcopy /E /Y /I "{stagingDir}\*" "{exeDir}\\"
echo [BFS Update] Reiniciando host...
del "%~f0"
start "" "{exeName}"
""";
        File.WriteAllText(scriptPath, scriptContent);
        System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo
        {
            FileName = "cmd.exe",
            Arguments = $"/C \"{scriptPath}\"",
            UseShellExecute = false,
            CreateNoWindow = true,
            WindowStyle = System.Diagnostics.ProcessWindowStyle.Hidden,
        });
    }

    // Graceful shutdown – the update script will restart the host.
    _ = Task.Run(async () =>
    {
        await Task.Delay(800);
        app.Lifetime.StopApplication();
    });

    return Results.Json(new { message = "Atualização iniciada. O host será reiniciado em instantes." });
});

IReadOnlyList<string> localIps = ConnectionQr.GetLocalIPv4Candidates();
string localIp = localIps[0];
string qrPayload = ConnectionQr.BuildPayloadJson(localIp, config.Port, config.Token, localIps);
string connectionString = ConnectionQr.BuildConnectionString(localIp, config.Port, config.Token);

Console.WriteLine();
Console.WriteLine($"BFS Remote Agent ({platform}) ouvindo na porta {config.Port}");
Console.WriteLine($"Endereço: {localIp}:{config.Port}");
if (localIps.Count > 1)
{
    Console.WriteLine($"Hosts alternativos: {string.Join(", ", localIps.Skip(1))}");
}
Console.WriteLine($"Token: {config.Token}");
Console.WriteLine($"Pasta de destino: {config.UploadDir}");
Console.WriteLine();
Console.WriteLine("Escaneie o QR code abaixo no app BFS Remote para conectar:");
Console.WriteLine();
Console.WriteLine(ConnectionQr.RenderAsciiQr(qrPayload));
Console.WriteLine($"QR em PNG na rede: http://{localIp}:{config.Port}/api/qr.png");
Console.WriteLine();
Console.WriteLine("Connection string (copie e cole no app):");
Console.WriteLine($"  {connectionString}");
Console.WriteLine();
Console.WriteLine("Para emulador, troque o host por:");
Console.WriteLine($"  Android: bfsremote://{config.Token}@10.0.2.2:{config.Port}");
Console.WriteLine($"  iOS simulador: bfsremote://{config.Token}@127.0.0.1:{config.Port}");
Console.WriteLine();

app.Run();

// ----- Request DTOs -----
record MoveRequest(int Dx, int Dy);
record ClickRequest(string? Button, bool Double);
record ButtonRequest(string? Button, bool Down);
record TypeRequest(string? Text);
record KeyRequest(string? Key, string[]? Modifiers);
record VolumeRequest(int Volume);
record UploadDirRequest(string? Path);

static class PortResolver
{
    public static int Resolve(int preferredPort)
    {
        const int maxAttempts = 100;
        for (int port = preferredPort; port < preferredPort + maxAttempts; port++)
        {
            if (IsPortAvailable(port))
            {
                return port;
            }
        }

        return preferredPort;
    }

    private static bool IsPortAvailable(int port)
    {
        try
        {
            using TcpListener listener = new(IPAddress.Any, port);
            listener.Start();
            return true;
        }
        catch (SocketException)
        {
            return false;
        }
    }
}
