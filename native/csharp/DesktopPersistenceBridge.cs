using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.IO.Pipes;
using System.Net;
using System.Net.Http;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace TdoCut.DesktopHost;

public sealed record DesktopServerStartupResult(
    string Url,
    Process? OwnedServerProcess,
    bool IsLocalBundledServer,
    string? SessionToken = null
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
        Timeout = Timeout.InfiniteTimeSpan,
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

        if (!TryParseQueryString(uri.Query, out var query))
        {
            return new TdocutDeepLinkPayload(false, uri.Scheme, action, "", "Malformed URI query encoding");
        }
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

    public static async Task<bool> HandleProtocolUriAsync(
        string rawUri,
        DesktopStoragePaths? customPaths = null,
        bool notifyRunningInstance = true)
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
            var pipeDelivered = false;
            if (notifyRunningInstance)
            {
                pipeDelivered = await TryNotifyRunningDesktopInstanceAsync(payload.Token);
            }

            // Forward token directly to an active unlocked local TDOCUT server if pipe did not handle it
            if (!pipeDelivered && File.Exists(paths.RuntimePortFile))
            {
                try
                {
                    var portJson = await File.ReadAllTextAsync(paths.RuntimePortFile, Encoding.UTF8);
                    using var doc = JsonDocument.Parse(portJson);
                    if (doc.RootElement.TryGetProperty("port", out var portProp) &&
                        portProp.TryGetInt32(out var port) &&
                        port > 0 && port <= 65535)
                    {
                        var runtimeUrl = $"http://127.0.0.1:{port}";
                        if (ProbeDesktopServerStatus(runtimeUrl) != DesktopServerProbeStatus.SessionLocked)
                        {
                            using var content = new StringContent(
                                JsonSerializer.Serialize(new { token = payload.Token }),
                                Encoding.UTF8,
                                "application/json"
                            );
                            using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(3));
                            await SharedHttpClient.PostAsync($"{runtimeUrl}/api/desktop/auth-callback", content, cts.Token);
                        }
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

    private static readonly SemaphoreSlim AuthSessionFileLock = new(1, 1);

    public static async Task SaveAuthSessionTokenAsync(
        string token,
        string action = "auth",
        DesktopStoragePaths? customPaths = null)
    {
        await AuthSessionFileLock.WaitAsync().ConfigureAwait(false);
        try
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
            var tempFile = $"{paths.AuthSessionFile}.{Guid.NewGuid():N}.tmp";
            await File.WriteAllTextAsync(tempFile, sessionPayload, Encoding.UTF8).ConfigureAwait(false);
            File.Move(tempFile, paths.AuthSessionFile, overwrite: true);
        }
        finally
        {
            AuthSessionFileLock.Release();
        }
    }

    public static async Task<bool> TryActivateRunningDesktopInstanceAsync()
    {
        if (!OperatingSystem.IsWindows()) return false;
        try
        {
            using var pipe = new NamedPipeClientStream(".", DesktopIpcPipeName, PipeDirection.Out);
            await pipe.ConnectAsync(900);
            var payload = Encoding.UTF8.GetBytes(JsonSerializer.Serialize(new { type = "focus" }));
            await pipe.WriteAsync(payload);
            await pipe.FlushAsync();
            return true;
        }
        catch
        {
            return false;
        }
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
            ? (Environment.ProcessPath ?? string.Empty)
            : executablePath.Trim();
        if (string.IsNullOrWhiteSpace(resolvedExe) ||
            resolvedExe.IndexOfAny(new[] { '"', '\r', '\n' }) >= 0 ||
            !File.Exists(resolvedExe))
        {
            return (false, "Invalid executable path for URL protocol registration.");
        }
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
            if (!proc.WaitForExit(5000))
            {
                try { proc.Kill(entireProcessTree: true); } catch { /* ignore */ }
                return (false, "reg.exe timed out after 5s.");
            }
            if (proc.ExitCode != 0)
            {
                var err = proc.StandardError.ReadToEnd();
                return (false, $"reg.exe exited with {proc.ExitCode}: {err}".Trim());
            }
        }

        return (true, $"Registered tdocut:// handler for {resolvedExe}");
    }

    public static string ResolveHostAppDirectory()
    {
        var procPath = Environment.ProcessPath;
        if (!string.IsNullOrWhiteSpace(procPath))
        {
            var procName = Path.GetFileNameWithoutExtension(procPath);
            if (!string.Equals(procName, "dotnet", StringComparison.OrdinalIgnoreCase))
            {
                var procDir = Path.GetDirectoryName(procPath);
                if (!string.IsNullOrWhiteSpace(procDir))
                {
                    return procDir.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
                }
            }
        }
        return AppContext.BaseDirectory.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
    }

    public static DesktopServerStartupResult EnsureDesktopBackendRunning(
        string? preferredUrl = null,
        DesktopStoragePaths? customPaths = null,
        bool requireSessionHeader = true)
    {
        var paths = EnsurePersistentDirectories(customPaths);
        Environment.SetEnvironmentVariable("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", null);
        Environment.SetEnvironmentVariable("WEBVIEW2_USER_DATA_FOLDER", paths.WebView2UserDataFolder);
        Environment.SetEnvironmentVariable("TDOCUT_DESKTOP_MODE", "1");
        Environment.SetEnvironmentVariable("TDOCUT_USER_DATA_DIR", paths.UserDataFolder);
        Environment.SetEnvironmentVariable("TDOCUT_PROJECTS_DIR", paths.ProjectsDir);
        Environment.SetEnvironmentVariable("TDOCUT_EXPORTS_DIR", paths.ExportsDir);

        var appDir = ResolveHostAppDirectory();
        var bundledBinDir = Path.Combine(appDir, "bin");
        var bundledRuntimeDir = Path.Combine(appDir, "runtime");
        var bundledPythonDir = Path.Combine(appDir, "python");
        var (engineRoot, engineBinDir, enginePythonDir) = ResolveEngineDirectories(paths);
        var pathParts = new List<string>();
        if (Directory.Exists(bundledBinDir)) pathParts.Add(bundledBinDir);
        if (Directory.Exists(bundledPythonDir)) pathParts.Add(bundledPythonDir);
        if (!string.IsNullOrWhiteSpace(engineBinDir)) pathParts.Add(engineBinDir);
        if (!string.IsNullOrWhiteSpace(enginePythonDir)) pathParts.Add(enginePythonDir);
        if (Directory.Exists(bundledRuntimeDir)) pathParts.Add(bundledRuntimeDir);
        pathParts.Add(appDir);
        var existingPath = Environment.GetEnvironmentVariable("PATH") ?? string.Empty;
        if (!string.IsNullOrWhiteSpace(existingPath)) pathParts.Add(existingPath);
        var mergedPath = string.Join(Path.PathSeparator, pathParts);
        Environment.SetEnvironmentVariable("PATH", mergedPath);
        Environment.SetEnvironmentVariable("TDOCUT_ENGINE_DIR", engineRoot);

        if (!string.IsNullOrWhiteSpace(preferredUrl))
        {
            return new DesktopServerStartupResult(preferredUrl.Trim(), null, false);
        }

        var existingLocalUrl = TryFindAliveRuntimeUrl(paths.RuntimePortFile);
        if (!string.IsNullOrWhiteSpace(existingLocalUrl) && !requireSessionHeader)
        {
            return new DesktopServerStartupResult(existingLocalUrl, null, true);
        }

        var bundledSeaEngine = Path.Combine(bundledRuntimeDir, OperatingSystem.IsWindows() ? "tdocut-engine.exe" : "tdocut-engine");
        var bundledNodeExe = Path.Combine(bundledRuntimeDir, OperatingSystem.IsWindows() ? "node.exe" : "node");
        var bundledServerMjs = Path.Combine(appDir, "server.mjs");
        var useSeaEngine = File.Exists(bundledSeaEngine);
        if (useSeaEngine || (File.Exists(bundledNodeExe) && File.Exists(bundledServerMjs)))
        {
            var freePort = AllocateLoopbackPort();
            var sessionToken = requireSessionHeader
                ? Convert.ToHexString(RandomNumberGenerator.GetBytes(32)).ToLowerInvariant()
                : null;
            var asmVer = typeof(DesktopPersistenceBridge).Assembly.GetName().Version;
            var hostAppVersion = asmVer is not null && asmVer.Major > 0
                ? $"{asmVer.Major}.{Math.Max(0, asmVer.Minor)}.{Math.Max(0, asmVer.Build)}"
                : "1.0.0";
            var serverPsi = useSeaEngine
                ? new ProcessStartInfo(bundledSeaEngine)
                : new ProcessStartInfo(bundledNodeExe, $"\"{bundledServerMjs}\"");
            serverPsi.WorkingDirectory = appDir;
            serverPsi.UseShellExecute = false;
            serverPsi.CreateNoWindow = true;
            serverPsi.Environment["NODE_ENV"] = "production";
            serverPsi.Environment["PORT"] = freePort.ToString();
            serverPsi.Environment["TDOCUT_DESKTOP_MODE"] = "1";
            serverPsi.Environment["TDOCUT_APP_VERSION"] = hostAppVersion;
            if (!string.IsNullOrWhiteSpace(sessionToken))
            {
                serverPsi.Environment["TDOCUT_DESKTOP_SESSION_KEY"] = sessionToken;
            }
            serverPsi.Environment["TDOCUT_USER_DATA_DIR"] = paths.UserDataFolder;
            serverPsi.Environment["WEBVIEW2_USER_DATA_FOLDER"] = paths.WebView2UserDataFolder;
            serverPsi.Environment["TDOCUT_PROJECTS_DIR"] = paths.ProjectsDir;
            serverPsi.Environment["TDOCUT_EXPORTS_DIR"] = paths.ExportsDir;
            serverPsi.Environment["PATH"] = mergedPath;
            var proc = Process.Start(serverPsi);

            var localBaseUrl = $"http://127.0.0.1:{freePort}";
            var resolvedUrl = WaitForServerReady(localBaseUrl, TimeSpan.FromSeconds(25), paths.RuntimePortFile, proc, sessionToken);
            if (!string.IsNullOrWhiteSpace(resolvedUrl))
            {
                return new DesktopServerStartupResult(resolvedUrl, proc, true, sessionToken);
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
        if (TryActivateRunningDesktopInstanceAsync().GetAwaiter().GetResult())
        {
            return true;
        }

        var paths = EnsurePersistentDirectories(customPaths);
        var startup = EnsureDesktopBackendRunning(
            string.Equals(targetUrl, "https://tdocut.vercel.app/?desktop_auth=1", StringComparison.OrdinalIgnoreCase) ||
            string.Equals(targetUrl, "https://tdocut.vercel.app/?desktop=1", StringComparison.OrdinalIgnoreCase)
                ? null
                : targetUrl,
            paths,
            requireSessionHeader: false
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
            if (!string.IsNullOrWhiteSpace(candidate))
            {
                var probe = ProbeDesktopServerStatus(candidate);
                if (probe == DesktopServerProbeStatus.Current)
                {
                    return candidate;
                }
                if (probe == DesktopServerProbeStatus.SessionLocked)
                {
                    var hasOtherHostWindow = false;
                    try
                    {
                        var curName = Process.GetCurrentProcess().ProcessName;
                        foreach (var sibling in Process.GetProcessesByName(curName))
                        {
                            using (sibling)
                            {
                                if (sibling.Id != Environment.ProcessId && !sibling.HasExited)
                                {
                                    hasOtherHostWindow = true;
                                    break;
                                }
                            }
                        }
                    }
                    catch
                    {
                        hasOtherHostWindow = true;
                    }
                    if (hasOtherHostWindow)
                    {
                        return null;
                    }
                }
            }
            // Terminate stale or orphaned background server so port 47920 stays reusable without origin drift
            if (oldPid > 0 && oldPid != Environment.ProcessId)
            {
                try
                {
                    using var oldProc = Process.GetProcessById(oldPid);
                    var baseDir = ResolveHostAppDirectory() + Path.DirectorySeparatorChar;
                    var exePath = oldProc.MainModule?.FileName ?? string.Empty;
                    var isBundledNode = !string.IsNullOrWhiteSpace(exePath) &&
                        exePath.StartsWith(baseDir, StringComparison.OrdinalIgnoreCase);
                    if (!oldProc.HasExited &&
                        (oldProc.ProcessName.Contains("node", StringComparison.OrdinalIgnoreCase) ||
                         oldProc.ProcessName.Contains("tdocut-engine", StringComparison.OrdinalIgnoreCase)) &&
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

    private enum DesktopServerProbeStatus
    {
        Unavailable,
        Outdated,
        SessionLocked,
        Current,
    }

    private static DesktopServerProbeStatus ProbeDesktopServerStatus(string baseUrl)
    {
        try
        {
            using var cts = new CancellationTokenSource(TimeSpan.FromMilliseconds(1200));
            using var res = SharedHttpClient.GetAsync($"{baseUrl.TrimEnd('/')}/api/app-info", cts.Token).GetAwaiter().GetResult();
            if (res.StatusCode == HttpStatusCode.Forbidden) return DesktopServerProbeStatus.SessionLocked;
            if (!res.IsSuccessStatusCode) return DesktopServerProbeStatus.Unavailable;
            var json = res.Content.ReadAsStringAsync().GetAwaiter().GetResult();
            using var doc = JsonDocument.Parse(json);
            if (doc.RootElement.TryGetProperty("desktopBridgeVersion", out var verProp) &&
                verProp.TryGetInt32(out var ver))
            {
                return ver >= MinimumDesktopBridgeVersion
                    ? DesktopServerProbeStatus.Current
                    : DesktopServerProbeStatus.Outdated;
            }
            return DesktopServerProbeStatus.Outdated;
        }
        catch
        {
            return DesktopServerProbeStatus.Unavailable;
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

    private static string? WaitForServerReady(
        string baseUrl,
        TimeSpan timeout,
        string? runtimePortFile = null,
        Process? serverProcess = null,
        string? sessionToken = null)
    {
        var deadline = DateTime.UtcNow + timeout;
        while (DateTime.UtcNow < deadline)
        {
            if (IsHttpEndpointAlive(baseUrl, sessionToken)) return baseUrl;
            if (!string.IsNullOrWhiteSpace(runtimePortFile) && serverProcess is not null)
            {
                var runtimeUrl = TryReadRuntimeUrlForPid(runtimePortFile, serverProcess.Id);
                if (!string.IsNullOrWhiteSpace(runtimeUrl) &&
                    !string.Equals(runtimeUrl, baseUrl, StringComparison.OrdinalIgnoreCase) &&
                    IsHttpEndpointAlive(runtimeUrl, sessionToken))
                {
                    return runtimeUrl;
                }
            }
            if (serverProcess is not null && serverProcess.HasExited)
            {
                return null;
            }
            System.Threading.Thread.Sleep(200);
        }
        return null;
    }

    private static string? TryReadRuntimeUrlForPid(string runtimePortFile, int expectedPid)
    {
        if (!File.Exists(runtimePortFile)) return null;
        try
        {
            using var doc = JsonDocument.Parse(File.ReadAllText(runtimePortFile, Encoding.UTF8));
            if (doc.RootElement.TryGetProperty("pid", out var pidProp) &&
                pidProp.TryGetInt32(out var pid) &&
                pid == expectedPid &&
                doc.RootElement.TryGetProperty("url", out var urlProp))
            {
                return urlProp.GetString()?.Trim();
            }
        }
        catch
        {
            // Ignore partial write
        }
        return null;
    }

    private static bool IsHttpEndpointAlive(string baseUrl, string? sessionToken = null)
    {
        try
        {
            using var cts = new CancellationTokenSource(TimeSpan.FromMilliseconds(800));
            using var req = new HttpRequestMessage(HttpMethod.Get, $"{baseUrl.TrimEnd('/')}/api/app-info");
            if (!string.IsNullOrWhiteSpace(sessionToken))
            {
                req.Headers.TryAddWithoutValidation("X-Tdocut-Session", sessionToken);
            }
            using var res = SharedHttpClient.SendAsync(req, cts.Token).GetAwaiter().GetResult();
            return res.IsSuccessStatusCode;
        }
        catch
        {
            return false;
        }
    }

    private static bool TryParseQueryString(string rawQuery, out Dictionary<string, string> dict)
    {
        dict = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        if (string.IsNullOrWhiteSpace(rawQuery)) return true;

        try
        {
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
            return true;
        }
        catch (UriFormatException)
        {
            dict.Clear();
            return false;
        }
    }

    private static int _enginePackSyncStarted;

    private static readonly string[] ManifestCandidateUrls =
    {
        "https://github.com/LoiHoRyan/TDO-CUT/releases/latest/download/latest.json",
        "https://tdocut.vercel.app/desktop-version.json",
    };

    private static readonly HashSet<string> TrustedEngineHosts = new(StringComparer.OrdinalIgnoreCase)
    {
        "github.com",
        "api.github.com",
        "objects.githubusercontent.com",
        "release-assets.githubusercontent.com",
        "raw.githubusercontent.com",
        "tdocut.vercel.app",
        "tdo-cut.vercel.app",
    };

    public static (string EngineRoot, string EngineBinDir, string EnginePythonDir) ResolveEngineDirectories(
        DesktopStoragePaths paths)
    {
        var engineRoot = Path.Combine(paths.UserDataFolder, "engine");
        return (
            engineRoot,
            Path.Combine(engineRoot, "bin"),
            Path.Combine(engineRoot, "python")
        );
    }

    public static bool IsTrustedEnginePackUrl(string? rawUrl)
    {
        if (string.IsNullOrWhiteSpace(rawUrl)) return false;
        if (!Uri.TryCreate(rawUrl.Trim(), UriKind.Absolute, out var uri)) return false;
        if (!string.Equals(uri.Scheme, "https", StringComparison.OrdinalIgnoreCase)) return false;
        if (!string.IsNullOrEmpty(uri.UserInfo)) return false;
        var host = uri.Host;
        return TrustedEngineHosts.Contains(host) ||
               host.EndsWith(".githubusercontent.com", StringComparison.OrdinalIgnoreCase);
    }

    private static bool HasExecutableInPaths(string exeName, DesktopStoragePaths paths)
    {
        var appDir = ResolveHostAppDirectory();
        var (_, engineBinDir, enginePythonDir) = ResolveEngineDirectories(paths);
        string[] probeDirs =
        {
            Path.Combine(appDir, "bin"),
            Path.Combine(appDir, "python"),
            engineBinDir,
            enginePythonDir,
        };
        foreach (var dir in probeDirs)
        {
            if (File.Exists(Path.Combine(dir, exeName))) return true;
        }
        var pathEnv = Environment.GetEnvironmentVariable("PATH") ?? string.Empty;
        foreach (var segment in pathEnv.Split(Path.PathSeparator, StringSplitOptions.RemoveEmptyEntries))
        {
            try
            {
                if (File.Exists(Path.Combine(segment.Trim(), exeName))) return true;
            }
            catch
            {
                // Ignore malformed PATH entries
            }
        }
        return false;
    }

    public static async Task EnsureEnginePackBackgroundAsync(
        DesktopStoragePaths paths,
        string? localServerBaseUrl = null,
        string? localSessionToken = null)
    {
        if (Interlocked.CompareExchange(ref _enginePackSyncStarted, 1, 0) != 0)
        {
            return;
        }

        var syncCompleted = false;
        try
        {
            var exeFfmpeg = OperatingSystem.IsWindows() ? "ffmpeg.exe" : "ffmpeg";
            var exePython = OperatingSystem.IsWindows() ? "python.exe" : "python3";
            if (HasExecutableInPaths(exeFfmpeg, paths) && HasExecutableInPaths(exePython, paths))
            {
                syncCompleted = true;
                return;
            }

            string? packUrl = null;
            string? packSha = null;
            foreach (var manifestUrl in ManifestCandidateUrls)
            {
                try
                {
                    using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(10));
                    var json = await SharedHttpClient.GetStringAsync(manifestUrl, cts.Token).ConfigureAwait(false);
                    using var doc = JsonDocument.Parse(json);
                    if (doc.RootElement.TryGetProperty("enginePack", out var ep) &&
                        ep.ValueKind == JsonValueKind.Object)
                    {
                        var url = ep.TryGetProperty("downloadUrl", out var uProp) ? uProp.GetString() : null;
                        var sha = ep.TryGetProperty("sha256", out var sProp) ? sProp.GetString() : null;
                        if (IsTrustedEnginePackUrl(url) &&
                            !string.IsNullOrWhiteSpace(sha) &&
                            sha.Trim().Length == 64)
                        {
                            packUrl = url!.Trim();
                            packSha = sha.Trim().ToLowerInvariant();
                            break;
                        }
                    }
                }
                catch
                {
                    // Try next manifest source
                }
            }

            if (string.IsNullOrWhiteSpace(packUrl) || string.IsNullOrWhiteSpace(packSha))
            {
                return;
            }

            var (engineRoot, engineBinDir, enginePythonDir) = ResolveEngineDirectories(paths);
            var tempZip = Path.Combine(paths.UserDataFolder, $"engine-pack-{Guid.NewGuid():N}.zip");
            var stagingDir = Path.Combine(paths.UserDataFolder, $"engine-staging-{Guid.NewGuid():N}");

            try
            {
                using var dlClient = new HttpClient { Timeout = TimeSpan.FromMinutes(10) };
                dlClient.DefaultRequestHeaders.UserAgent.ParseAdd("TDOCUT-Desktop-EnginePack/1.0");
                using (var resp = await dlClient.GetAsync(packUrl, HttpCompletionOption.ResponseHeadersRead).ConfigureAwait(false))
                {
                    if (!resp.IsSuccessStatusCode) return;
                    await using var fs = new FileStream(tempZip, FileMode.Create, FileAccess.Write, FileShare.None);
                    await resp.Content.CopyToAsync(fs).ConfigureAwait(false);
                }

                string actualHash;
                await using (var verifyFs = new FileStream(tempZip, FileMode.Open, FileAccess.Read, FileShare.Read))
                {
                    var hashBytes = await SHA256.HashDataAsync(verifyFs).ConfigureAwait(false);
                    actualHash = Convert.ToHexString(hashBytes).ToLowerInvariant();
                }

                if (!string.Equals(actualHash, packSha, StringComparison.OrdinalIgnoreCase))
                {
                    return;
                }

                Directory.CreateDirectory(stagingDir);
                ZipFile.ExtractToDirectory(tempZip, stagingDir, overwriteFiles: true);

                var stagedBin = Path.Combine(stagingDir, "bin");
                if (!Directory.Exists(stagedBin) || !File.Exists(Path.Combine(stagedBin, exeFfmpeg)))
                {
                    return;
                }

                Directory.CreateDirectory(engineRoot);
                var stagedPython = Path.Combine(stagingDir, "python");
                var binBackupDir = $"{engineBinDir}.bak-{Guid.NewGuid():N}";
                var pyBackupDir = $"{enginePythonDir}.bak-{Guid.NewGuid():N}";
                var movedBinBackup = false;
                var movedBinNew = false;
                var movedPyBackup = false;
                var movedPyNew = false;
                try
                {
                    if (Directory.Exists(engineBinDir))
                    {
                        Directory.Move(engineBinDir, binBackupDir);
                        movedBinBackup = true;
                    }
                    Directory.Move(stagedBin, engineBinDir);
                    movedBinNew = true;

                    if (Directory.Exists(stagedPython))
                    {
                        if (Directory.Exists(enginePythonDir))
                        {
                            Directory.Move(enginePythonDir, pyBackupDir);
                            movedPyBackup = true;
                        }
                        Directory.Move(stagedPython, enginePythonDir);
                        movedPyNew = true;
                    }

                    if (movedBinBackup && Directory.Exists(binBackupDir))
                    {
                        try { Directory.Delete(binBackupDir, recursive: true); } catch { }
                    }
                    if (movedPyBackup && Directory.Exists(pyBackupDir))
                    {
                        try { Directory.Delete(pyBackupDir, recursive: true); } catch { }
                    }
                }
                catch
                {
                    if (movedPyNew && Directory.Exists(enginePythonDir))
                    {
                        try { Directory.Delete(enginePythonDir, recursive: true); } catch { }
                    }
                    if (movedPyBackup && Directory.Exists(pyBackupDir) && !Directory.Exists(enginePythonDir))
                    {
                        try { Directory.Move(pyBackupDir, enginePythonDir); } catch { }
                    }
                    if (movedBinNew && Directory.Exists(engineBinDir))
                    {
                        try { Directory.Delete(engineBinDir, recursive: true); } catch { }
                    }
                    if (movedBinBackup && Directory.Exists(binBackupDir) && !Directory.Exists(engineBinDir))
                    {
                        try { Directory.Move(binBackupDir, engineBinDir); } catch { }
                    }
                    throw;
                }

                syncCompleted = true;
                var currentPath = Environment.GetEnvironmentVariable("PATH") ?? string.Empty;
                var newPath = string.Join(Path.PathSeparator, new[] { engineBinDir, enginePythonDir, currentPath });
                Environment.SetEnvironmentVariable("PATH", newPath);

                if (!string.IsNullOrWhiteSpace(localServerBaseUrl))
                {
                    try
                    {
                        using var refreshCts = new CancellationTokenSource(TimeSpan.FromSeconds(5));
                        using var refreshReq = new HttpRequestMessage(
                            HttpMethod.Get,
                            $"{localServerBaseUrl.TrimEnd('/')}/api/health?refresh=1"
                        );
                        if (!string.IsNullOrWhiteSpace(localSessionToken))
                        {
                            refreshReq.Headers.TryAddWithoutValidation("X-Tdocut-Session", localSessionToken);
                        }
                        using var _ = await SharedHttpClient.SendAsync(
                            refreshReq,
                            refreshCts.Token
                        ).ConfigureAwait(false);
                    }
                    catch
                    {
                        // Non-fatal; server probes PATH dynamically on demand too
                    }
                }
            }
            finally
            {
                try { if (File.Exists(tempZip)) File.Delete(tempZip); } catch { }
                try { if (Directory.Exists(stagingDir)) Directory.Delete(stagingDir, recursive: true); } catch { }
            }
        }
        catch
        {
            // Background download failure never crashes Desktop studio
        }
        finally
        {
            if (!syncCompleted)
            {
                Interlocked.Exchange(ref _enginePackSyncStarted, 0);
            }
        }
    }
}
