using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net.Http;
using System.Text;
using System.Text.Json;
using System.Threading.Tasks;

namespace TdoCut.DesktopHost;

public sealed record DesktopStoragePaths(
    string UserDataFolder,
    string WebView2UserDataFolder,
    string VideosRoot,
    string ProjectsDir,
    string ExportsDir,
    string AuthSessionFile,
    string RuntimePortFile
);

public sealed record TdocutDeepLinkPayload(
    bool IsValid,
    string Scheme,
    string Action,
    string Token,
    string Error
);

public static class DesktopPersistenceBridge
{
    public static DesktopStoragePaths ResolvePaths(
        string? localAppDataOverride = null,
        string? videosRootOverride = null)
    {
        string userDataFolder;
        if (!string.IsNullOrWhiteSpace(localAppDataOverride))
        {
            userDataFolder = Path.Combine(localAppDataOverride.Trim(), "TDOCUT", "UserData");
        }
        else if (OperatingSystem.IsWindows())
        {
            var localAppData = Environment.GetEnvironmentVariable("LOCALAPPDATA");
            if (string.IsNullOrWhiteSpace(localAppData))
            {
                localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            }
            if (string.IsNullOrWhiteSpace(localAppData))
            {
                localAppData = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),
                    "AppData",
                    "Local"
                );
            }
            userDataFolder = Path.Combine(localAppData, "TDOCUT", "UserData");
        }
        else
        {
            var xdgData = Environment.GetEnvironmentVariable("XDG_DATA_HOME");
            if (string.IsNullOrWhiteSpace(xdgData))
            {
                xdgData = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),
                    ".local",
                    "share"
                );
            }
            userDataFolder = Path.Combine(xdgData, "TDOCUT", "UserData");
        }

        string videosRoot;
        if (!string.IsNullOrWhiteSpace(videosRootOverride))
        {
            videosRoot = Path.Combine(videosRootOverride.Trim(), "TDOCUT");
        }
        else
        {
            var myVideos = Environment.GetFolderPath(Environment.SpecialFolder.MyVideos);
            if (string.IsNullOrWhiteSpace(myVideos))
            {
                myVideos = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),
                    "Videos"
                );
            }
            videosRoot = Path.Combine(myVideos, "TDOCUT");
        }

        var projectsDir = Path.Combine(videosRoot, "Projects");
        var exportsDir = Path.Combine(videosRoot, "Exports");
        var authSessionFile = Path.Combine(userDataFolder, "auth-session.json");
        var runtimePortFile = Path.Combine(userDataFolder, "runtime-port.json");

        return new DesktopStoragePaths(
            UserDataFolder: userDataFolder,
            WebView2UserDataFolder: userDataFolder,
            VideosRoot: videosRoot,
            ProjectsDir: projectsDir,
            ExportsDir: exportsDir,
            AuthSessionFile: authSessionFile,
            RuntimePortFile: runtimePortFile
        );
    }

    public static DesktopStoragePaths EnsurePersistentDirectories(DesktopStoragePaths? customPaths = null)
    {
        var paths = customPaths ?? ResolvePaths();
        Directory.CreateDirectory(paths.UserDataFolder);
        Directory.CreateDirectory(paths.VideosRoot);
        Directory.CreateDirectory(paths.ProjectsDir);
        Directory.CreateDirectory(paths.ExportsDir);
        return paths;
    }

    public static TdocutDeepLinkPayload ParseDeepLinkUri(string? rawUri)
    {
        if (string.IsNullOrWhiteSpace(rawUri) ||
            !Uri.TryCreate(rawUri.Trim(), UriKind.Absolute, out var uri))
        {
            return new TdocutDeepLinkPayload(false, "", "", "", "Invalid URI");
        }

        if (!string.Equals(uri.Scheme, "tdocut", StringComparison.OrdinalIgnoreCase))
        {
            return new TdocutDeepLinkPayload(false, uri.Scheme, "", "", "Unsupported URI scheme");
        }

        var action = string.IsNullOrWhiteSpace(uri.Host)
            ? uri.AbsolutePath.Trim('/')
            : uri.Host.Trim().ToLowerInvariant();
        if (string.IsNullOrWhiteSpace(action))
        {
            action = "open";
        }

        var query = ParseQueryString(uri.Query);
        query.TryGetValue("token", out var token);
        query.TryGetValue("error", out var err);

        if (string.Equals(action, "auth", StringComparison.OrdinalIgnoreCase) &&
            string.IsNullOrWhiteSpace(token) &&
            string.IsNullOrWhiteSpace(err))
        {
            return new TdocutDeepLinkPayload(false, uri.Scheme, action, "", "Missing auth token");
        }

        return new TdocutDeepLinkPayload(
            IsValid: true,
            Scheme: "tdocut",
            Action: action,
            Token: (token ?? string.Empty).Trim(),
            Error: (err ?? string.Empty).Trim()
        );
    }

    public static async Task<bool> HandleProtocolUriAsync(string rawUri, DesktopStoragePaths? customPaths = null)
    {
        var payload = ParseDeepLinkUri(rawUri);
        if (!payload.IsValid)
        {
            return false;
        }

        var paths = EnsurePersistentDirectories(customPaths);
        if (!string.IsNullOrWhiteSpace(payload.Token))
        {
            var sessionPayload = JsonSerializer.Serialize(new
            {
                token = payload.Token,
                action = payload.Action,
                receivedAtUtc = DateTime.UtcNow.ToString("O"),
            });
            await File.WriteAllTextAsync(paths.AuthSessionFile, sessionPayload, Encoding.UTF8);

            // Forward token directly to an active local TDOCUT server if running
            if (File.Exists(paths.RuntimePortFile))
            {
                try
                {
                    var portJson = await File.ReadAllTextAsync(paths.RuntimePortFile, Encoding.UTF8);
                    using var doc = JsonDocument.Parse(portJson);
                    if (doc.RootElement.TryGetProperty("port", out var portProp) &&
                        portProp.TryGetInt32(out var port) &&
                        port > 0 && port <= 65535)
                    {
                        using var client = new HttpClient { Timeout = TimeSpan.FromSeconds(3) };
                        using var content = new StringContent(
                            JsonSerializer.Serialize(new { token = payload.Token }),
                            Encoding.UTF8,
                            "application/json"
                        );
                        await client.PostAsync($"http://127.0.0.1:{port}/api/desktop/auth-callback", content);
                    }
                }
                catch
                {
                    // Running server callback is best-effort; auth-session.json persists for next launch
                }
            }
        }

        return true;
    }

    public static (bool Success, string Message) RegisterWindowsUrlProtocol(string? executablePath = null)
    {
        if (!OperatingSystem.IsWindows())
        {
            return (false, "Registry URL protocol registration is only applicable on Windows.");
        }

        var resolvedExe = string.IsNullOrWhiteSpace(executablePath)
            ? (Environment.ProcessPath ?? AppContext.BaseDirectory)
            : executablePath.Trim();
        var commandValue = $"\\\"{resolvedExe}\\\" --handle-uri \\\"%1\\\"";

        var commands = new[]
        {
            "add \"HKCU\\Software\\Classes\\tdocut\" /ve /d \"URL:TDOCUT Protocol\" /f",
            "add \"HKCU\\Software\\Classes\\tdocut\" /v \"URL Protocol\" /d \"\" /f",
            $"add \"HKCU\\Software\\Classes\\tdocut\\DefaultIcon\" /ve /d \"\\\"{resolvedExe}\\\",0\" /f",
            $"add \"HKCU\\Software\\Classes\\tdocut\\shell\\open\\command\" /ve /d \"{commandValue}\" /f",
        };

        foreach (var regArgs in commands)
        {
            var psi = new ProcessStartInfo("reg.exe", regArgs)
            {
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
            };
            using var proc = Process.Start(psi);
            if (proc is null)
            {
                return (false, "Unable to start reg.exe.");
            }
            proc.WaitForExit(5000);
            if (proc.ExitCode != 0)
            {
                var err = proc.StandardError.ReadToEnd();
                return (false, $"reg.exe exited with {proc.ExitCode}: {err}".Trim());
            }
        }

        return (true, $"Registered tdocut:// handler for {resolvedExe}");
    }

    public static bool LaunchDesktopWebViewShell(string targetUrl, DesktopStoragePaths? customPaths = null)
    {
        var paths = EnsurePersistentDirectories(customPaths);
        Environment.SetEnvironmentVariable("WEBVIEW2_USER_DATA_FOLDER", paths.WebView2UserDataFolder);
        Environment.SetEnvironmentVariable("TDOCUT_DESKTOP_MODE", "1");
        Environment.SetEnvironmentVariable("TDOCUT_USER_DATA_DIR", paths.UserDataFolder);
        Environment.SetEnvironmentVariable("TDOCUT_PROJECTS_DIR", paths.ProjectsDir);
        Environment.SetEnvironmentVariable("TDOCUT_EXPORTS_DIR", paths.ExportsDir);

        if (!OperatingSystem.IsWindows())
        {
            return false;
        }

        var browserCandidates = new[]
        {
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "Microsoft", "Edge", "Application", "msedge.exe"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Microsoft", "Edge", "Application", "msedge.exe"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Google", "Chrome", "Application", "chrome.exe"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "Google", "Chrome", "Application", "chrome.exe"),
        };

        foreach (var browserExe in browserCandidates)
        {
            if (string.IsNullOrWhiteSpace(browserExe) || !File.Exists(browserExe)) continue;
            var psi = new ProcessStartInfo(browserExe)
            {
                Arguments = $"--app=\"{targetUrl}\" --user-data-dir=\"{paths.WebView2UserDataFolder}\" --no-first-run",
                UseShellExecute = false,
            };
            Process.Start(psi);
            return true;
        }

        Process.Start(new ProcessStartInfo(targetUrl) { UseShellExecute = true });
        return true;
    }

    private static Dictionary<string, string> ParseQueryString(string rawQuery)
    {
        var dict = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        if (string.IsNullOrWhiteSpace(rawQuery)) return dict;

        var trimmed = rawQuery.TrimStart('?');
        foreach (var pair in trimmed.Split('&', StringSplitOptions.RemoveEmptyEntries))
        {
            var idx = pair.IndexOf('=');
            if (idx < 0)
            {
                dict[Uri.UnescapeDataString(pair.Replace('+', ' '))] = string.Empty;
                continue;
            }
            var key = Uri.UnescapeDataString(pair[..idx].Replace('+', ' '));
            var val = Uri.UnescapeDataString(pair[(idx + 1)..].Replace('+', ' '));
            dict[key] = val;
        }
        return dict;
    }
}
