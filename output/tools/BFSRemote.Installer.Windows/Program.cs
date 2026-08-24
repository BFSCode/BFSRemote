using System.Diagnostics;
using System.Dynamic;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using Microsoft.Win32;

namespace BFSRemote.Installer.Windows;

internal static class Program
{
    private const string PayloadResourceName = "BFSRemote.Windows.Payload.zip";

    private static int Main()
    {
        if (!OperatingSystem.IsWindows())
        {
            Console.Error.WriteLine("Este instalador deve ser executado no Windows.");
            return 1;
        }

        string tempRoot = Path.Combine(Path.GetTempPath(), $"BFSRemoteInstaller-{Guid.NewGuid():N}");

        try
        {
            string installRoot = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "BFSRemote");
            string agentInstallDir = Path.Combine(installRoot, "agent");
            string trayInstallDir = Path.Combine(installRoot, "tray");

            string payloadRoot = ExtractPayload(tempRoot);
            string agentPayloadDir = Path.Combine(payloadRoot, "agent");
            string trayPayloadDir = Path.Combine(payloadRoot, "tray");

            StopProcess("BFSRemote.Host");
            StopProcess("BFSRemote.Agent");
            StopProcess("BFSRemote.Tray.Windows");

            ReplaceDirectory(agentPayloadDir, agentInstallDir);
            ReplaceDirectory(trayPayloadDir, trayInstallDir);

            string agentExePath = Path.Combine(agentInstallDir, "BFSRemote.Host.exe");
            string trayExePath = Path.Combine(trayInstallDir, "BFSRemote.Tray.Windows.exe");

            RegisterStartup(agentExePath, trayExePath);
            CreateShortcuts(trayExePath, trayInstallDir);

            StartInstalledProcess(trayExePath, trayInstallDir);

            Console.WriteLine($"Instalado em: {installRoot}");
            Console.WriteLine($"Executavel do agente: {agentExePath}");
            Console.WriteLine($"Executavel do tray: {trayExePath}");
            Console.WriteLine("O tray inicia o agente em segundo plano, sem depender do terminal aberto.");

            return 0;
        }
        catch (Exception ex)
        {
            Console.Error.WriteLine(ex.Message);
            return 1;
        }
        finally
        {
            if (Directory.Exists(tempRoot))
            {
                Directory.Delete(tempRoot, true);
            }
        }
    }

    private static string ExtractPayload(string tempRoot)
    {
        Directory.CreateDirectory(tempRoot);

        using Stream? payloadStream = Assembly.GetExecutingAssembly()
            .GetManifestResourceStream(PayloadResourceName);

        if (payloadStream is null)
        {
            throw new InvalidOperationException(
                "Payload do instalador nao encontrado. Gere o instalador com output/build-installers.sh.");
        }

        string zipPath = Path.Combine(tempRoot, "windows-payload.zip");

        using (FileStream zipFile = File.Create(zipPath))
        {
            payloadStream.CopyTo(zipFile);
        }

        string extractDir = Path.Combine(tempRoot, "payload");
        ZipFile.ExtractToDirectory(zipPath, extractDir);

        if (Directory.Exists(Path.Combine(extractDir, "agent")) && Directory.Exists(Path.Combine(extractDir, "tray")))
        {
            return extractDir;
        }

        string? nestedRoot = Directory.GetDirectories(extractDir)
            .FirstOrDefault(
                directory =>
                    Directory.Exists(Path.Combine(directory, "agent")) &&
                    Directory.Exists(Path.Combine(directory, "tray")));

        if (nestedRoot is null)
        {
            throw new InvalidOperationException("Payload do instalador invalido.");
        }

        return nestedRoot;
    }

    private static void ReplaceDirectory(string sourceDir, string destinationDir)
    {
        if (!Directory.Exists(sourceDir))
        {
            throw new DirectoryNotFoundException($"Diretorio do payload nao encontrado: {sourceDir}");
        }

        if (Directory.Exists(destinationDir))
        {
            Directory.Delete(destinationDir, true);
        }

        CopyDirectory(sourceDir, destinationDir);
    }

    private static void CopyDirectory(string sourceDir, string destinationDir)
    {
        Directory.CreateDirectory(destinationDir);

        foreach (string directory in Directory.GetDirectories(sourceDir, "*", SearchOption.AllDirectories))
        {
            string relativePath = Path.GetRelativePath(sourceDir, directory);
            Directory.CreateDirectory(Path.Combine(destinationDir, relativePath));
        }

        foreach (string filePath in Directory.GetFiles(sourceDir, "*", SearchOption.AllDirectories))
        {
            string relativePath = Path.GetRelativePath(sourceDir, filePath);
            string destinationPath = Path.Combine(destinationDir, relativePath);
            string? destinationParent = Path.GetDirectoryName(destinationPath);

            if (!string.IsNullOrWhiteSpace(destinationParent))
            {
                Directory.CreateDirectory(destinationParent);
            }

            File.Copy(filePath, destinationPath, true);
        }
    }

    private static void RegisterStartup(string agentExePath, string trayExePath)
    {
        using RegistryKey runKey = Registry.CurrentUser.CreateSubKey(
            @"Software\Microsoft\Windows\CurrentVersion\Run")
            ?? throw new InvalidOperationException("Nao foi possivel abrir a chave de inicializacao do Windows.");

        runKey.SetValue("BFSRemoteTray", $"\"{trayExePath}\"");
        runKey.DeleteValue("BFSRemoteAgent", false);
    }

    private static void CreateShortcuts(string trayExePath, string trayWorkingDirectory)
    {
        string desktopPath = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
        string programsPath = Environment.GetFolderPath(Environment.SpecialFolder.Programs);

        string desktopShortcutPath = Path.Combine(desktopPath, "BFS Remote.lnk");
        string startMenuDir = Path.Combine(programsPath, "BFS Remote");
        string startMenuShortcutPath = Path.Combine(startMenuDir, "BFS Remote.lnk");

        Directory.CreateDirectory(startMenuDir);

        CreateShortcut(desktopShortcutPath, trayExePath, trayWorkingDirectory);
        CreateShortcut(startMenuShortcutPath, trayExePath, trayWorkingDirectory);
    }

    private static void CreateShortcut(string shortcutPath, string targetPath, string workingDirectory)
    {
        Type? shellType = Type.GetTypeFromProgID("WScript.Shell");

        if (shellType is null)
        {
            throw new InvalidOperationException("Nao foi possivel criar atalhos no Windows.");
        }

        object shell = Activator.CreateInstance(shellType)
            ?? throw new InvalidOperationException("Nao foi possivel iniciar o shell do Windows.");

        try
        {
            object? shortcutObject = shellType.InvokeMember(
                "CreateShortcut",
                BindingFlags.InvokeMethod,
                binder: null,
                target: shell,
                args: new object[] { shortcutPath });

            if (shortcutObject is null)
            {
                throw new InvalidOperationException("Nao foi possivel criar o atalho do Windows.");
            }

            dynamic shortcut = shortcutObject;

            shortcut.TargetPath = targetPath;
            shortcut.WorkingDirectory = workingDirectory;
            shortcut.IconLocation = $"{targetPath},0";
            shortcut.Save();
        }
        finally
        {
            Marshal.FinalReleaseComObject(shell);
        }
    }

    private static void StopProcess(string processName)
    {
        foreach (Process process in Process.GetProcessesByName(processName))
        {
            try
            {
                process.Kill(true);
                process.WaitForExit();
            }
            catch
            {
            }
            finally
            {
                process.Dispose();
            }
        }
    }

    private static void StartInstalledProcess(string executablePath, string workingDirectory)
    {
        Process.Start(
            new ProcessStartInfo
            {
                FileName = executablePath,
                WorkingDirectory = workingDirectory,
                UseShellExecute = true,
            });
    }
}