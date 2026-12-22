using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Pipes;
using System.Net;
using System.Net.Http;
using System.Net.Sockets;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace TdoCut.DesktopHost;

public sealed record DesktopServerStartupResult(
    string Url,
    Process? OwnedServerProcess,
    bool IsLocalBundledServer
);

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
    private static readonly HttpClient SharedHttpClient = new()
    {
        Timeout = TimeSpan.FromSeconds(4),
    };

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
            await SaveAuthSessionTokenAsync(payload.Token, payload.Action, paths);

            // Forward token over Windows Named Pipe to any running TDOCUT Desktop instance
            await TryNotifyRunningDesktopInstanceAsync(payload.Token);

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
                        using var content = new StringContent(
                            JsonSerializer.Serialize(new { token = payload.Token }),
                            Encoding.UTF8,
                            "application/json"
                        );
                        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(3));
                        await SharedHttpClient.PostAsync($"http://127.0.0.1:{port}/api/desktop/auth-callback", content, cts.Token);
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

    public const string DesktopIpcPipeName = "TDOCUT_DESKTOP_IPC_PIPE";

    public static async Task SaveAuthSessionTokenAsync(
        string token,
        string action = "auth",
        DesktopStoragePaths? customPaths = null)
    {
        var paths = EnsurePersistentDirectories(customPaths);
        var clean = (token ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(clean))
        {
            if (File.Exists(paths.AuthSessionFile))
            {
                File.Delete(paths.AuthSessionFile);
            }
            return;
        }
        var sessionPayload = JsonSerializer.Serialize(new
        {
            token = clean,
            action,
            receivedAtUtc = DateTime.UtcNow.ToString("O"),
        });
        await File.WriteAllTextAsync(paths.AuthSessionFile, sessionPayload, Encoding.UTF8);
    }

    public static async Task<bool> TryNotifyRunningDesktopInstanceAsync(string token)
    {
        if (!OperatingSystem.IsWindows() || string.IsNullOrWhiteSpace(token)) return false;
        try
        {
            using var pipe = new NamedPipeClientStream(".", DesktopIpcPipeName, PipeDirection.Out);
            await pipe.ConnectAsync(1200);
            var payload = Encoding.UTF8.GetBytes(JsonSerializer.Serialize(new
            {
                type = "auth-token",
                token = token.Trim(),
            }));
            await pipe.WriteAsync(payload);
            await pipe.FlushAsync();
            return true;
        }
        catch
        {
            return false;
        }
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

    public static DesktopServerStartupResult EnsureDesktopBackendRunning(
        string? preferredUrl = null,
        DesktopStoragePaths? customPaths = null)
    {
        var paths = EnsurePersistentDirectories(customPaths);
        Environment.SetEnvironmentVariable("WEBVIEW2_USER_DATA_FOLDER", paths.WebView2UserDataFolder);
        Environment.SetEnvironmentVariable("TDOCUT_DESKTOP_MODE", "1");
        Environment.SetEnvironmentVariable("TDOCUT_USER_DATA_DIR", paths.UserDataFolder);
        Environment.SetEnvironmentVariable("TDOCUT_PROJECTS_DIR", paths.ProjectsDir);
        Environment.SetEnvironmentVariable("TDOCUT_EXPORTS_DIR", paths.ExportsDir);

        var appDir = AppContext.BaseDirectory.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
        var bundledBinDir = Path.Combine(appDir, "bin");
        var bundledRuntimeDir = Path.Combine(appDir, "runtime");
        var bundledPythonDir = Path.Combine(appDir, "python");
        var pathParts = new List<string>();
        if (Directory.Exists(bundledBinDir)) pathParts.Add(bundledBinDir);
        if (Directory.Exists(bundledRuntimeDir)) pathParts.Add(bundledRuntimeDir);
        if (Directory.Exists(bundledPythonDir)) pathParts.Add(bundledPythonDir);
        pathParts.Add(appDir);
        var existingPath = Environment.GetEnvironmentVariable("PATH") ?? string.Empty;
        if (!string.IsNullOrWhiteSpace(existingPath)) pathParts.Add(existingPath);
        var mergedPath = string.Join(Path.PathSeparator, pathParts);
        Environment.SetEnvironmentVariable("PATH", mergedPath);

        if (!string.IsNullOrWhiteSpace(preferredUrl))
        {
            return new DesktopServerStartupResult(preferredUrl.Trim(), null, false);
        }

        var existingLocalUrl = TryFindAliveRuntimeUrl(paths.RuntimePortFile);
        if (!string.IsNullOrWhiteSpace(existingLocalUrl))
        {
            return new DesktopServerStartupResult(existingLocalUrl, null, true);
        }

        var bundledNodeExe = Path.Combine(bundledRuntimeDir, OperatingSystem.IsWindows() ? "node.exe" : "node");
        var bundledServerMjs = Path.Combine(appDir, "server.mjs");
        if (File.Exists(bundledNodeExe) && File.Exists(bundledServerMjs))
        {
            var freePort = AllocateLoopbackPort();
            var serverPsi = new ProcessStartInfo(bundledNodeExe, $"\"{bundledServerMjs}\"")
            {
                WorkingDirectory = appDir,
                UseShellExecute = false,
                CreateNoWindow = true,
            };
            serverPsi.Environment["NODE_ENV"] = "production";
            serverPsi.Environment["PORT"] = freePort.ToString();
            serverPsi.Environment["TDOCUT_DESKTOP_MODE"] = "1";
            serverPsi.Environment["TDOCUT_USER_DATA_DIR"] = paths.UserDataFolder;
            serverPsi.Environment["WEBVIEW2_USER_DATA_FOLDER"] = paths.WebView2UserDataFolder;
            serverPsi.Environment["TDOCUT_PROJECTS_DIR"] = paths.ProjectsDir;
            serverPsi.Environment["TDOCUT_EXPORTS_DIR"] = paths.ExportsDir;
            serverPsi.Environment["PATH"] = mergedPath;
            var proc = Process.Start(serverPsi);

            var localBaseUrl = $"http://127.0.0.1:{freePort}";
            if (WaitForServerReady(localBaseUrl, TimeSpan.FromSeconds(25)))
            {
                return new DesktopServerStartupResult(localBaseUrl, proc, true);
            }
            try
            {
                if (proc is not null && !proc.HasExited) proc.Kill(entireProcessTree: true);
            }
            catch
            {
                // Ignore cleanup failure
            }
        }

        return new DesktopServerStartupResult("https://tdocut.vercel.app/?desktop=1", null, false);
    }

    public static bool LaunchDesktopWebViewShell(string targetUrl, DesktopStoragePaths? customPaths = null)
    {
        var paths = EnsurePersistentDirectories(customPaths);
        var startup = EnsureDesktopBackendRunning(
            string.Equals(targetUrl, "https://tdocut.vercel.app/?desktop_auth=1", StringComparison.OrdinalIgnoreCase)
                ? null
                : targetUrl,
            paths
        );
        targetUrl = startup.Url;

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

    private const int MinimumDesktopBridgeVersion = 3;

    private static string? TryFindAliveRuntimeUrl(string runtimePortFile)
    {
        if (!File.Exists(runtimePortFile)) return null;
        try
        {
            using var doc = JsonDocument.Parse(File.ReadAllText(runtimePortFile, Encoding.UTF8));
            var candidate = doc.RootElement.TryGetProperty("url", out var urlProp) ? urlProp.GetString() : null;
            var oldPid = doc.RootElement.TryGetProperty("pid", out var pidProp) && pidProp.TryGetInt32(out var parsedPid)
                ? parsedPid
                : 0;
            if (!string.IsNullOrWhiteSpace(candidate) && IsDesktopServerCurrent(candidate))
            {
                return candidate;
            }
            // Terminate stale background server from an older build so the bundled server.mjs binds cleanly
            if (oldPid > 0 && oldPid != Environment.ProcessId)
            {
                try
                {
                    using var oldProc = Process.GetProcessById(oldPid);
                    var baseDir = AppContext.BaseDirectory.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
                    var exePath = oldProc.MainModule?.FileName ?? string.Empty;
                    var isBundledNode = !string.IsNullOrWhiteSpace(exePath) &&
                        exePath.StartsWith(baseDir, StringComparison.OrdinalIgnoreCase);
                    if (!oldProc.HasExited &&
                        oldProc.ProcessName.Contains("node", StringComparison.OrdinalIgnoreCase) &&
                        isBundledNode)
                    {
                        oldProc.Kill(entireProcessTree: true);
                        oldProc.WaitForExit(2000);
                    }
                }
                catch
                {
                    // Ignore inaccessible or already exited process
                }
            }
        }
        catch
        {
            // Ignore stale runtime-port.json
        }
        return null;
    }

    private static bool IsDesktopServerCurrent(string baseUrl)
    {
        try
        {
            using var cts = new CancellationTokenSource(TimeSpan.FromMilliseconds(1200));
            using var res = SharedHttpClient.GetAsync($"{baseUrl.TrimEnd('/')}/api/app-info", cts.Token).GetAwaiter().GetResult();
            if (!res.IsSuccessStatusCode) return false;
            var json = res.Content.ReadAsStringAsync().GetAwaiter().GetResult();
            using var doc = JsonDocument.Parse(json);
            if (doc.RootElement.TryGetProperty("desktopBridgeVersion", out var verProp) &&
                verProp.TryGetInt32(out var ver))
            {
                return ver >= MinimumDesktopBridgeVersion;
            }
            return false;
        }
        catch
        {
            return false;
        }
    }

    private static int AllocateLoopbackPort()
    {
        // Prefer a deterministic local port so IndexedDB/localStorage stay on the same origin across restarts
        int[] preferredPorts = { 47920, 47921, 47922, 47923 };
        foreach (var candidate in preferredPorts)
        {
            try
            {
                using var preferred = new TcpListener(IPAddress.Loopback, candidate);
                preferred.Start();
                preferred.Stop();
                return candidate;
            }
            catch
            {
                // Port busy, try next preferred or dynamic fallback
            }
        }
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        var port = ((IPEndPoint)listener.LocalEndpoint).Port;
        listener.Stop();
        return port;
    }

    private static bool WaitForServerReady(string baseUrl, TimeSpan timeout)
    {
        var deadline = DateTime.UtcNow + timeout;
        while (DateTime.UtcNow < deadline)
        {
            if (IsHttpEndpointAlive(baseUrl)) return true;
            System.Threading.Thread.Sleep(200);
        }
        return false;
    }

    private static bool IsHttpEndpointAlive(string baseUrl)
    {
        try
        {
            using var cts = new CancellationTokenSource(TimeSpan.FromMilliseconds(800));
            using var res = SharedHttpClient.GetAsync($"{baseUrl.TrimEnd('/')}/api/app-info", cts.Token).GetAwaiter().GetResult();
            return res.IsSuccessStatusCode;
        }
        catch
        {
            return false;
        }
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
