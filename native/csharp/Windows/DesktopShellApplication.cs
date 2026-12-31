using System;
using System.Diagnostics;
using System.IO;
using System.IO.Pipes;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Media.Imaging;
using System.Windows.Shell;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

namespace TdoCut.DesktopHost.Windows;

internal static class DesktopShellApplication
{
    public static int Run(string? explicitUrl = null, string? initialDeepLinkToken = null)
    {
        if (Thread.CurrentThread.GetApartmentState() != ApartmentState.STA)
        {
            var exitCode = 0;
            var staThread = new Thread(() =>
            {
                exitCode = RunOnStaThread(explicitUrl, initialDeepLinkToken);
            });
            staThread.SetApartmentState(ApartmentState.STA);
            staThread.Start();
            staThread.Join();
            return exitCode;
        }
        return RunOnStaThread(explicitUrl, initialDeepLinkToken);
    }

    private static int RunOnStaThread(string? explicitUrl, string? initialDeepLinkToken)
    {
        var app = new Application
        {
            ShutdownMode = ShutdownMode.OnExplicitShutdown,
        };

        var paths = DesktopPersistenceBridge.EnsurePersistentDirectories();
        DesktopPersistenceBridge.RegisterWindowsUrlProtocol();

        var splash = new SplashWindow();
        var mainWindow = new MainDesktopWindow(paths, explicitUrl, initialDeepLinkToken, splash);
        app.MainWindow = mainWindow;
        mainWindow.Closed += (_, _) => app.Shutdown();

        app.Startup += (_, _) =>
        {
            splash.Show();
            _ = mainWindow.InitializeAndShowAsync();
        };

        return app.Run();
    }

    internal static ImageSource? LoadEmbeddedLogoImage()
    {
        try
        {
            var asm = Assembly.GetExecutingAssembly();
            using var stream = asm.GetManifestResourceStream("TDOCUT.logo.png");
            if (stream is null) return null;
            var bmp = new BitmapImage();
            bmp.BeginInit();
            bmp.CacheOption = BitmapCacheOption.OnLoad;
            bmp.StreamSource = stream;
            bmp.EndInit();
            bmp.Freeze();
            return bmp;
        }
        catch
        {
            return null;
        }
    }

    internal static ImageSource? LoadAppIconImage()
    {
        try
        {
            var appDir = DesktopPersistenceBridge.ResolveHostAppDirectory();
            var iconPath = Path.Combine(appDir, "favicon.ico");
            if (!File.Exists(iconPath))
            {
                iconPath = Path.Combine(appDir, "app.ico");
            }
            if (File.Exists(iconPath))
            {
                var uri = new Uri(iconPath, UriKind.Absolute);
                var decoder = BitmapDecoder.Create(
                    uri,
                    BitmapCreateOptions.PreservePixelFormat,
                    BitmapCacheOption.OnLoad
                );
                if (decoder.Frames.Count > 0)
                {
                    var frame = decoder.Frames[^1];
                    frame.Freeze();
                    return frame;
                }
            }
        }
        catch
        {
            // Fall back to embedded logo PNG
        }
        return LoadEmbeddedLogoImage();
    }
}

internal sealed class SplashWindow : Window
{
    private readonly Border _progressFill;

    public SplashWindow()
    {
        Title = "TDOCUT Studio";
        Width = 420;
        Height = 280;
        WindowStyle = WindowStyle.None;
        AllowsTransparency = true;
        Background = Brushes.Transparent;
        ResizeMode = ResizeMode.NoResize;
        WindowStartupLocation = WindowStartupLocation.CenterScreen;
        Topmost = true;
        ShowInTaskbar = true;
        Icon = DesktopShellApplication.LoadAppIconImage();

        var rootBorder = new Border
        {
            CornerRadius = new CornerRadius(18),
            Background = new SolidColorBrush(Color.FromRgb(12, 14, 20)),
            BorderBrush = new SolidColorBrush(Color.FromRgb(38, 44, 60)),
            BorderThickness = new Thickness(1),
            Padding = new Thickness(28),
        };

        var stack = new StackPanel
        {
            VerticalAlignment = VerticalAlignment.Center,
            HorizontalAlignment = HorizontalAlignment.Center,
        };

        var logoCard = new Border
        {
            Width = 76,
            Height = 76,
            CornerRadius = new CornerRadius(18),
            Background = Brushes.White,
            Padding = new Thickness(6),
            HorizontalAlignment = HorizontalAlignment.Center,
            Margin = new Thickness(0, 0, 0, 16),
        };
        var logoImg = new Image
        {
            Source = DesktopShellApplication.LoadEmbeddedLogoImage(),
            Stretch = Stretch.Uniform,
        };
        RenderOptions.SetBitmapScalingMode(logoImg, BitmapScalingMode.HighQuality);
        logoCard.Child = logoImg;
        stack.Children.Add(logoCard);

        stack.Children.Add(new TextBlock
        {
            Text = "TDOCUT",
            FontFamily = new FontFamily("Segoe UI"),
            FontSize = 24,
            FontWeight = FontWeights.ExtraBold,
            Foreground = Brushes.White,
            HorizontalAlignment = HorizontalAlignment.Center,
        });

        stack.Children.Add(new TextBlock
        {
            Text = "Multi-Track Desktop Studio · 1.0.0",
            FontFamily = new FontFamily("Segoe UI"),
            FontSize = 12,
            Foreground = new SolidColorBrush(Color.FromRgb(161, 161, 170)),
            HorizontalAlignment = HorizontalAlignment.Center,
            Margin = new Thickness(0, 4, 0, 20),
        });

        var progressTrack = new Border
        {
            Width = 220,
            Height = 4,
            CornerRadius = new CornerRadius(2),
            Background = new SolidColorBrush(Color.FromRgb(28, 32, 44)),
            ClipToBounds = true,
            HorizontalAlignment = HorizontalAlignment.Center,
        };

        _progressFill = new Border
        {
            Width = 90,
            Height = 4,
            CornerRadius = new CornerRadius(2),
            Background = new SolidColorBrush(Color.FromRgb(0, 202, 224)),
            HorizontalAlignment = HorizontalAlignment.Left,
            RenderTransform = new TranslateTransform(-90, 0),
        };
        progressTrack.Child = _progressFill;
        stack.Children.Add(progressTrack);

        rootBorder.Child = stack;
        Content = rootBorder;

        Loaded += (_, _) =>
        {
            var anim = new DoubleAnimation(-90, 220, TimeSpan.FromSeconds(1.15))
            {
                RepeatBehavior = RepeatBehavior.Forever,
                EasingFunction = new SineEase { EasingMode = EasingMode.EaseInOut },
            };
            if (_progressFill.RenderTransform is TranslateTransform tt)
            {
                tt.BeginAnimation(TranslateTransform.XProperty, anim);
            }
        };
    }
}

internal sealed class MainDesktopWindow : Window
{
    private readonly DesktopStoragePaths _paths;
    private readonly string? _explicitUrl;
    private readonly SplashWindow _splash;
    private readonly WebView2 _webView;
    private readonly CancellationTokenSource _pipeCts = new();
    private Process? _ownedServerProcess;
    private string? _localSessionToken;
    private string? _pendingToken;
    private bool _splashDismissed;

    private readonly double _savedLeft;
    private readonly double _savedTop;

    public MainDesktopWindow(
        DesktopStoragePaths paths,
        string? explicitUrl,
        string? initialDeepLinkToken,
        SplashWindow splash)
    {
        _paths = paths;
        _explicitUrl = explicitUrl;
        _pendingToken = initialDeepLinkToken;
        _splash = splash;

        Title = "TDOCUT";
        Width = Math.Min(1440, SystemParameters.WorkArea.Width * 0.92);
        Height = Math.Min(900, SystemParameters.WorkArea.Height * 0.92);
        MinWidth = 980;
        MinHeight = 640;
        WindowStyle = WindowStyle.None;
        ResizeMode = ResizeMode.CanResize;
        WindowStartupLocation = WindowStartupLocation.Manual;
        _savedLeft = SystemParameters.WorkArea.Left + (SystemParameters.WorkArea.Width - Width) / 2.0;
        _savedTop = SystemParameters.WorkArea.Top + (SystemParameters.WorkArea.Height - Height) / 2.0;
        Left = -32000;
        Top = -32000;
        ShowActivated = false;
        ShowInTaskbar = false;
        Background = new SolidColorBrush(Color.FromRgb(13, 14, 18));
        Icon = DesktopShellApplication.LoadAppIconImage();

        WindowChrome.SetWindowChrome(this, new WindowChrome
        {
            CaptionHeight = 0,
            ResizeBorderThickness = new Thickness(6),
            GlassFrameThickness = new Thickness(0),
            CornerRadius = new CornerRadius(8),
            UseAeroCaptionButtons = false,
        });

        _webView = new WebView2
        {
            DefaultBackgroundColor = System.Drawing.Color.FromArgb(255, 13, 14, 18),
        };
        Content = _webView;

        SourceInitialized += OnWindowSourceInitialized;
        StateChanged += (_, _) => NotifyWindowStateToWeb();
        Closing += OnWindowClosing;
    }

    private void OnWindowSourceInitialized(object? sender, EventArgs e)
    {
        if (PresentationSource.FromVisual(this) is HwndSource source)
        {
            source.AddHook(WndProc);
        }
    }

    private void OnWindowClosing(object? sender, System.ComponentModel.CancelEventArgs e)
    {
        try
        {
            _pipeCts.Cancel();
            _pipeCts.Dispose();
        }
        catch
        {
            // Ignore pipe cancellation cleanup errors
        }
        try
        {
            if (_ownedServerProcess is not null && !_ownedServerProcess.HasExited)
            {
                _ownedServerProcess.Kill(entireProcessTree: true);
                _ownedServerProcess.WaitForExit(300);
            }
        }
        catch
        {
            // Ignore cleanup errors on exit
        }
        try
        {
            _webView.Dispose();
        }
        catch
        {
            // Ignore WebView disposal errors
        }
    }

    public async Task InitializeAndShowAsync()
    {
        try
        {
            var startup = await Task.Run(() =>
                DesktopPersistenceBridge.EnsureDesktopBackendRunning(_explicitUrl, _paths)
            ).ConfigureAwait(false);
            _ownedServerProcess = startup.OwnedServerProcess;
            _localSessionToken = startup.SessionToken;

            await Dispatcher.InvokeAsync(async () =>
            {
                // Start MainDesktopWindow offscreen so WebView2 HwndHost initializes cleanly under SplashWindow
                if (!IsVisible) Show();

                // Safety fallback: reveal window even if WebView2 navigation takes >5s
                _ = Task.Delay(5000).ContinueWith(_ => Dispatcher.InvokeAsync(DismissSplashAndShowMain));

                Environment.SetEnvironmentVariable("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", null);
                var envOptions = new CoreWebView2EnvironmentOptions(
                    "--enable-features=SharedArrayBuffer,WebCodecs --ignore-gpu-blocklist --enable-gpu-rasterization --enable-zero-copy --autoplay-policy=no-user-gesture-required"
                );
                var env = await CoreWebView2Environment.CreateAsync(
                    browserExecutableFolder: null,
                    userDataFolder: _paths.WebView2UserDataFolder,
                    options: envOptions
                );

                await _webView.EnsureCoreWebView2Async(env);
                var core = _webView.CoreWebView2;

                core.Settings.AreDefaultContextMenusEnabled = false;
                core.Settings.AreBrowserAcceleratorKeysEnabled = false;
                core.Settings.IsZoomControlEnabled = false;
                // Keep IsPinchZoomEnabled = true so Precision Touchpad emits ctrlKey wheel events to Timeline zoom,
                // while window wheel preventDefault + ZoomFactorChanged locks browser page zoom at 1.0.
                core.Settings.IsPinchZoomEnabled = true;
                core.Settings.IsStatusBarEnabled = false;
                core.Settings.AreDevToolsEnabled = false;
                core.Settings.AreDefaultScriptDialogsEnabled = true;

                _webView.ZoomFactor = 1.0;
                _webView.ZoomFactorChanged += (_, _) =>
                {
                    if (Math.Abs(_webView.ZoomFactor - 1.0) > 0.001)
                    {
                        _webView.ZoomFactor = 1.0;
                    }
                };

                await core.AddScriptToExecuteOnDocumentCreatedAsync(
                    @"window.__TDOCUT_DESKTOP__ = true;
window.__TDOCUT_API_ORIGIN__ = 'https://tdocut.vercel.app';
window.addEventListener('wheel', function(e) { if (e.ctrlKey) { e.preventDefault(); } }, { passive: false });
window.addEventListener('keydown', function(e) {
  if ((e.ctrlKey || e.metaKey) && (e.key === '+' || e.key === '-' || e.key === '=' || e.key === '0')) {
    e.preventDefault();
  }
}, { capture: true });"
                );

                core.WebMessageReceived += OnWebMessageReceived;
                core.DownloadStarting += OnDownloadStarting;
                core.NewWindowRequested += OnNewWindowRequested;
                core.ProcessFailed += OnWebViewProcessFailed;
                core.DOMContentLoaded += (_, _) => Dispatcher.InvokeAsync(DismissSplashAndShowMain);
                core.NavigationCompleted += OnNavigationCompleted;

                StartDeepLinkNamedPipeListener();

                if (startup.IsLocalBundledServer && !string.IsNullOrWhiteSpace(_localSessionToken))
                {
                    var localRootFilter = $"{startup.Url.TrimEnd('/')}/*";
                    core.AddWebResourceRequestedFilter(localRootFilter, CoreWebView2WebResourceContext.All);
                    core.WebResourceRequested += (_, args) =>
                    {
                        try
                        {
                            args.Request.Headers.SetHeader("X-Tdocut-Session", _localSessionToken);
                        }
                        catch
                        {
                            // Ignore immutable header errors
                        }
                    };
                }

                _webView.Source = new Uri(startup.Url, UriKind.Absolute);
                _ = DesktopPersistenceBridge.EnsureEnginePackBackgroundAsync(
                    _paths,
                    startup.IsLocalBundledServer ? startup.Url : null,
                    _localSessionToken
                );
            }).Task.Unwrap();
        }
        catch (Exception ex)
        {
            await Dispatcher.InvokeAsync(() =>
            {
                DismissSplashAndShowMain();
                MessageBox.Show(
                    this,
                    $"TDOCUT Desktop failed to initialize WebView2:\n{ex.Message}",
                    "TDOCUT Studio",
                    MessageBoxButton.OK,
                    MessageBoxImage.Error
                );
                Close();
            });
        }
    }

    private readonly List<DateTime> _reloadTimestamps = new();

    private void OnNavigationCompleted(object? sender, CoreWebView2NavigationCompletedEventArgs e)
    {
        DismissSplashAndShowMain();
        NotifyWindowStateToWeb();

        if (e.IsSuccess && !string.IsNullOrWhiteSpace(_pendingToken))
        {
            InjectAuthTokenIntoWebView(_pendingToken);
        }
    }

    private void DismissSplashAndShowMain()
    {
        if (_splashDismissed) return;
        _splashDismissed = true;
        try
        {
            Left = _savedLeft;
            Top = _savedTop;
            ShowInTaskbar = true;
            if (!IsVisible) Show();
            Activate();
            _splash.Close();
        }
        catch
        {
            // Ignore splash close error
        }
    }

    private void OnWebViewProcessFailed(object? sender, CoreWebView2ProcessFailedEventArgs e)
    {
        if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited)
        {
            Dispatcher.InvokeAsync(() =>
            {
                System.Windows.MessageBox.Show(
                    this,
                    "The WebView2 browser engine exited unexpectedly. Please restart TDOCUT Desktop.",
                    "TDOCUT Desktop",
                    MessageBoxButton.OK,
                    MessageBoxImage.Warning
                );
                Close();
            });
            return;
        }
        Dispatcher.InvokeAsync(() =>
        {
            var now = DateTime.UtcNow;
            _reloadTimestamps.RemoveAll(t => (now - t).TotalSeconds > 30);
            if (_reloadTimestamps.Count >= 3)
            {
                System.Windows.MessageBox.Show(
                    this,
                    "TDOCUT Desktop encountered repeated renderer crashes. Please restart the app.",
                    "TDOCUT Desktop",
                    MessageBoxButton.OK,
                    MessageBoxImage.Error
                );
                return;
            }
            _reloadTimestamps.Add(now);
            try
            {
                _webView.Reload();
            }
            catch
            {
                // Ignore reload error
            }
        });
    }

    private void OnDownloadStarting(object? sender, CoreWebView2DownloadStartingEventArgs e)
    {
        try
        {
            Directory.CreateDirectory(_paths.ExportsDir);
            var rawName = Path.GetFileName(e.ResultFilePath);
            if (string.IsNullOrWhiteSpace(rawName))
            {
                rawName = $"tdocut_export_{DateTime.Now:yyyyMMdd_HHmmss}.mp4";
            }
            var targetPath = Path.Combine(_paths.ExportsDir, rawName);
            if (File.Exists(targetPath))
            {
                var stem = Path.GetFileNameWithoutExtension(rawName);
                var ext = Path.GetExtension(rawName);
                for (int i = 1; i < 100; i++)
                {
                    var candidate = Path.Combine(_paths.ExportsDir, $"{stem} ({i}){ext}");
                    if (!File.Exists(candidate))
                    {
                        targetPath = candidate;
                        break;
                    }
                }
            }
            e.ResultFilePath = targetPath;
            e.Handled = true;
            var op = e.DownloadOperation;
            op.StateChanged += (_, _) =>
            {
                if (op.State == CoreWebView2DownloadState.Completed)
                {
                    Dispatcher.InvokeAsync(() =>
                    {
                        _webView.CoreWebView2?.PostWebMessageAsJson(
                            JsonSerializer.Serialize(new
                            {
                                type = "desktop-download-completed",
                                path = targetPath,
                            })
                        );
                    });
                }
            };
        }
        catch
        {
            // Keep default download behavior if interception fails
        }
    }

    private void OnNewWindowRequested(object? sender, CoreWebView2NewWindowRequestedEventArgs e)
    {
        if (!string.IsNullOrWhiteSpace(e.Uri) &&
            Uri.TryCreate(e.Uri, UriKind.Absolute, out var target) &&
            (target.Scheme == Uri.UriSchemeHttps || target.Scheme == Uri.UriSchemeHttp))
        {
            var isLoopback = target.Host.Equals("127.0.0.1", StringComparison.OrdinalIgnoreCase) ||
                             target.Host.Equals("localhost", StringComparison.OrdinalIgnoreCase);
            if (!isLoopback)
            {
                e.Handled = true;
                OpenExternalUrl(target.AbsoluteUri);
            }
        }
    }

    private void OnWebMessageReceived(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        try
        {
            using var doc = JsonDocument.Parse(e.WebMessageAsJson);
            if (!doc.RootElement.TryGetProperty("type", out var typeProp)) return;
            var msgType = typeProp.GetString();

            switch (msgType)
            {
                case "window-minimize":
                    WindowState = WindowState.Minimized;
                    break;

                case "window-maximize":
                    WindowState = WindowState == WindowState.Maximized
                        ? WindowState.Normal
                        : WindowState.Maximized;
                    NotifyWindowStateToWeb();
                    break;

                case "window-close":
                    Close();
                    break;

                case "start-drag":
                    if (Mouse.LeftButton == MouseButtonState.Pressed)
                    {
                        try
                        {
                            if (WindowState == WindowState.Maximized)
                            {
                                var relPos = Mouse.GetPosition(this);
                                var widthBefore = Math.Max(1.0, ActualWidth);
                                var ratioX = Math.Clamp(relPos.X / widthBefore, 0.1, 0.9);
                                var cursorPoint = PointToScreen(relPos);
                                var source = PresentationSource.FromVisual(this);
                                var scaleX = source?.CompositionTarget?.TransformFromDevice.M11 ?? 1.0;
                                var scaleY = source?.CompositionTarget?.TransformFromDevice.M22 ?? 1.0;
                                WindowState = WindowState.Normal;
                                Left = cursorPoint.X * scaleX - RestoreBounds.Width * ratioX;
                                Top = Math.Max(0, cursorPoint.Y * scaleY - Math.Min(relPos.Y, 24));
                                NotifyWindowStateToWeb();
                            }
                            DragMove();
                        }
                        catch
                        {
                            // Ignore transient drag errors
                        }
                    }
                    break;

                case "open-external-url":
                    if (doc.RootElement.TryGetProperty("url", out var urlProp))
                    {
                        OpenExternalUrl(urlProp.GetString());
                    }
                    break;

                case "save-auth-token":
                    if (doc.RootElement.TryGetProperty("token", out var tokProp))
                    {
                        var tok = tokProp.GetString() ?? string.Empty;
                        _ = DesktopPersistenceBridge.SaveAuthSessionTokenAsync(tok, "web", _paths);
                    }
                    break;

                case "clear-auth-token":
                    _pendingToken = null;
                    _ = DesktopPersistenceBridge.SaveAuthSessionTokenAsync(string.Empty, "signout", _paths);
                    break;

                case "request-pending-auth-token":
                    if (!string.IsNullOrWhiteSpace(_pendingToken))
                    {
                        var tok = _pendingToken;
                        _pendingToken = null;
                        InjectAuthTokenIntoWebView(tok);
                    }
                    break;

                case "pick-export-save-path":
                {
                    var requestId = doc.RootElement.TryGetProperty("requestId", out var reqProp)
                        ? reqProp.GetString() ?? string.Empty
                        : string.Empty;
                    var suggestedName = doc.RootElement.TryGetProperty("suggestedName", out var nameProp)
                        ? nameProp.GetString() ?? "tdocut_export.mp4"
                        : "tdocut_export.mp4";
                    var initialDir = doc.RootElement.TryGetProperty("initialDir", out var dirProp)
                        ? dirProp.GetString()
                        : null;
                    if (string.IsNullOrWhiteSpace(initialDir) || !Directory.Exists(initialDir))
                    {
                        Directory.CreateDirectory(_paths.ExportsDir);
                        initialDir = _paths.ExportsDir;
                    }
                    var ext = Path.GetExtension(suggestedName).TrimStart('.').ToLowerInvariant();
                    if (string.IsNullOrWhiteSpace(ext)) ext = "mp4";
                    var dlg = new Microsoft.Win32.SaveFileDialog
                    {
                        Title = "TDOCUT - Save Exported File",
                        InitialDirectory = initialDir,
                        FileName = Path.GetFileName(suggestedName),
                        DefaultExt = "." + ext,
                        Filter = $"{ext.ToUpperInvariant()} Media (*.{ext})|*.{ext}|All Files (*.*)|*.*",
                        AddExtension = true,
                        OverwritePrompt = true,
                    };
                    // Defer modal dialog outside WebMessageReceived COM stack to avoid WebView2 reentrancy freeze
                    Dispatcher.BeginInvoke(() =>
                    {
                        try
                        {
                            var confirmed = dlg.ShowDialog(this) == true;
                            if (confirmed && !string.IsNullOrWhiteSpace(dlg.FileName))
                            {
                                RecordApprovedExportPath(dlg.FileName);
                            }
                            _webView.CoreWebView2?.PostWebMessageAsJson(
                                JsonSerializer.Serialize(new
                                {
                                    type = "export-save-path-selected",
                                    requestId,
                                    cancelled = !confirmed,
                                    path = confirmed ? dlg.FileName : null,
                                })
                            );
                        }
                        catch
                        {
                            // Ignore closed window / disposed WebView2 errors
                        }
                    });
                    break;
                }

                case "open-path-in-explorer":
                {
                    var targetPath = doc.RootElement.TryGetProperty("path", out var pathProp)
                        ? pathProp.GetString()
                        : null;
                    if (string.IsNullOrWhiteSpace(targetPath))
                    {
                        Directory.CreateDirectory(_paths.ExportsDir);
                        targetPath = _paths.ExportsDir;
                    }
                    if (File.Exists(targetPath))
                    {
                        Process.Start(new ProcessStartInfo("explorer.exe", $"/select,\"{targetPath}\"")
                        {
                            UseShellExecute = true,
                        });
                    }
                    else if (Directory.Exists(targetPath))
                    {
                        Process.Start(new ProcessStartInfo("explorer.exe", $"\"{targetPath}\"")
                        {
                            UseShellExecute = true,
                        });
                    }
                    else
                    {
                        var parentDir = Path.GetDirectoryName(targetPath);
                        if (!string.IsNullOrWhiteSpace(parentDir) && Directory.Exists(parentDir))
                        {
                            Process.Start(new ProcessStartInfo("explorer.exe", $"\"{parentDir}\"")
                            {
                                UseShellExecute = true,
                            });
                        }
                    }
                    break;
                }

                case "open-media-file":
                {
                    var mediaPath = doc.RootElement.TryGetProperty("path", out var mediaProp)
                        ? mediaProp.GetString()
                        : null;
                    if (!string.IsNullOrWhiteSpace(mediaPath) && File.Exists(mediaPath))
                    {
                        var ext = Path.GetExtension(mediaPath).ToLowerInvariant();
                        var allowed = ext is ".mp4" or ".mov" or ".webm" or ".mkv" or ".gif" or ".mp3" or ".wav" or ".m4a" or ".aac" or ".png" or ".jpg" or ".jpeg" or ".srt";
                        if (allowed)
                        {
                            Process.Start(new ProcessStartInfo(mediaPath) { UseShellExecute = true });
                        }
                    }
                    break;
                }

                case "launch-installer-update":
                {
                    var installerPath = doc.RootElement.TryGetProperty("path", out var instProp)
                        ? instProp.GetString()
                        : null;
                    if (!string.IsNullOrWhiteSpace(installerPath))
                    {
                        var updatesRoot = Path.GetFullPath(Path.Combine(_paths.UserDataFolder, "Updates"))
                            .TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
                        var candidatePath = Path.GetFullPath(installerPath.Trim());
                        if (
                            candidatePath.StartsWith(updatesRoot, StringComparison.OrdinalIgnoreCase) &&
                            string.Equals(Path.GetExtension(candidatePath), ".exe", StringComparison.OrdinalIgnoreCase) &&
                            File.Exists(candidatePath)
                        )
                        {
                            try
                            {
                                Process.Start(new ProcessStartInfo(candidatePath, "/SILENT /CLOSEAPPLICATIONS /RESTARTAPPLICATIONS")
                                {
                                    UseShellExecute = true,
                                });
                                Dispatcher.BeginInvoke(() => Close());
                            }
                            catch (Exception ex)
                            {
                                Dispatcher.BeginInvoke(() =>
                                {
                                    try
                                    {
                                        _webView.CoreWebView2?.PostWebMessageAsJson(
                                            JsonSerializer.Serialize(new
                                            {
                                                type = "installer-update-error",
                                                error = ex.Message,
                                            })
                                        );
                                    }
                                    catch
                                    {
                                        // Ignore closed WebView2
                                    }
                                });
                            }
                        }
                    }
                    break;
                }
            }
        }
        catch
        {
            // Ignore malformed IPC messages
        }
    }

    private void NotifyWindowStateToWeb()
    {
        try
        {
            _webView.CoreWebView2?.PostWebMessageAsJson(
                JsonSerializer.Serialize(new
                {
                    type = "window-state",
                    maximized = WindowState == WindowState.Maximized,
                })
            );
        }
        catch
        {
            // Ignore if WebView2 is not ready yet
        }
    }

    private void RecordApprovedExportPath(string selectedFilePath)
    {
        try
        {
            var fullPath = Path.GetFullPath(selectedFilePath.Trim());
            var allowlistPath = Path.Combine(_paths.UserDataFolder, "approved-export-paths.json");
            Directory.CreateDirectory(_paths.UserDataFolder);
            var list = new List<string>();
            if (File.Exists(allowlistPath))
            {
                try
                {
                    var existing = JsonSerializer.Deserialize<List<string>>(File.ReadAllText(allowlistPath, Encoding.UTF8));
                    if (existing is not null) list.AddRange(existing.Where(p => !string.IsNullOrWhiteSpace(p)));
                }
                catch
                {
                    // Ignore malformed allowlist and recreate
                }
            }
            list.RemoveAll(p => string.Equals(p, fullPath, StringComparison.OrdinalIgnoreCase));
            list.Add(fullPath);
            if (list.Count > 32)
            {
                list.RemoveRange(0, list.Count - 32);
            }
            File.WriteAllText(allowlistPath, JsonSerializer.Serialize(list, new JsonSerializerOptions { WriteIndented = true }), Encoding.UTF8);
        }
        catch
        {
            // Best-effort allowlist persistence
        }
    }

    private void InjectAuthTokenIntoWebView(string token)
    {
        if (string.IsNullOrWhiteSpace(token)) return;
        Dispatcher.InvokeAsync(() =>
        {
            try
            {
                if (WindowState == WindowState.Minimized)
                {
                    WindowState = WindowState.Normal;
                }
                Show();
                Activate();
                _webView.CoreWebView2?.PostWebMessageAsJson(
                    JsonSerializer.Serialize(new
                    {
                        type = "auth-token",
                        token = token.Trim(),
                    })
                );
            }
            catch
            {
                // Ignore if WebView2 unavailable
            }
        });
    }

    private void StartDeepLinkNamedPipeListener()
    {
        const int MaxPipePayloadBytes = 16 * 1024;
        _ = Task.Run(async () =>
        {
            while (!_pipeCts.IsCancellationRequested)
            {
                try
                {
                    using var server = new NamedPipeServerStream(
                        DesktopPersistenceBridge.DesktopIpcPipeName,
                        PipeDirection.In,
                        1,
                        PipeTransmissionMode.Byte,
                        PipeOptions.Asynchronous | PipeOptions.CurrentUserOnly
                    );
                    await server.WaitForConnectionAsync(_pipeCts.Token);
                    using var ms = new MemoryStream();
                    var buffer = new byte[4096];
                    var exceeded = false;
                    while (true)
                    {
                        var read = await server.ReadAsync(buffer.AsMemory(0, buffer.Length), _pipeCts.Token);
                        if (read <= 0) break;
                        if (ms.Length + read > MaxPipePayloadBytes)
                        {
                            exceeded = true;
                            break;
                        }
                        ms.Write(buffer, 0, read);
                    }
                    if (exceeded || ms.Length == 0) continue;
                    var raw = Encoding.UTF8.GetString(ms.ToArray());
                    using var doc = JsonDocument.Parse(raw);
                    var msgType = doc.RootElement.TryGetProperty("type", out var ipcTypeProp)
                        ? ipcTypeProp.GetString()
                        : null;
                    if (string.Equals(msgType, "focus", StringComparison.OrdinalIgnoreCase))
                    {
                        _ = Dispatcher.BeginInvoke(() =>
                        {
                            if (WindowState == WindowState.Minimized)
                            {
                                WindowState = WindowState.Normal;
                            }
                            Activate();
                            Topmost = true;
                            Topmost = false;
                            Focus();
                        });
                    }
                    if (doc.RootElement.TryGetProperty("token", out var tokProp))
                    {
                        var tok = tokProp.GetString();
                        if (!string.IsNullOrWhiteSpace(tok))
                        {
                            InjectAuthTokenIntoWebView(tok);
                        }
                    }
                }
                catch (OperationCanceledException)
                {
                    break;
                }
                catch
                {
                    try
                    {
                        await Task.Delay(250, _pipeCts.Token).ConfigureAwait(false);
                    }
                    catch (OperationCanceledException)
                    {
                        break;
                    }
                }
            }
        }, _pipeCts.Token);
    }

    private static void OpenExternalUrl(string? url)
    {
        if (string.IsNullOrWhiteSpace(url)) return;
        if (!Uri.TryCreate(url.Trim(), UriKind.Absolute, out var uri)) return;
        if (uri.Scheme != Uri.UriSchemeHttps && uri.Scheme != Uri.UriSchemeHttp) return;
        Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true });
    }

    // Keep Maximized Frameless Window within Windows WorkArea (never covers Taskbar)
    private IntPtr WndProc(IntPtr hwnd, int msg, IntPtr wParam, IntPtr lParam, ref bool handled)
    {
        const int WM_GETMINMAXINFO = 0x0024;
        if (msg == WM_GETMINMAXINFO)
        {
            WmGetMinMaxInfo(hwnd, lParam);
            handled = true;
        }
        return IntPtr.Zero;
    }

    private static void WmGetMinMaxInfo(IntPtr hwnd, IntPtr lParam)
    {
        var mmi = Marshal.PtrToStructure<MINMAXINFO>(lParam);
        const int MONITOR_DEFAULTTONEAREST = 0x00000002;
        var monitor = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST);
        if (monitor != IntPtr.Zero)
        {
            var monitorInfo = new MONITORINFO { cbSize = Marshal.SizeOf<MONITORINFO>() };
            if (GetMonitorInfo(monitor, ref monitorInfo))
            {
                var rcWork = monitorInfo.rcWork;
                var rcMonitor = monitorInfo.rcMonitor;
                mmi.ptMaxPosition.x = Math.Abs(rcWork.left - rcMonitor.left);
                mmi.ptMaxPosition.y = Math.Abs(rcWork.top - rcMonitor.top);
                mmi.ptMaxSize.x = Math.Abs(rcWork.right - rcWork.left);
                mmi.ptMaxSize.y = Math.Abs(rcWork.bottom - rcWork.top);
            }
        }
        Marshal.StructureToPtr(mmi, lParam, true);
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct POINT { public int x; public int y; }

    [StructLayout(LayoutKind.Sequential)]
    private struct MINMAXINFO
    {
        public POINT ptReserved;
        public POINT ptMaxSize;
        public POINT ptMaxPosition;
        public POINT ptMinTrackSize;
        public POINT ptMaxTrackSize;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct RECT { public int left; public int top; public int right; public int bottom; }

    [StructLayout(LayoutKind.Sequential)]
    private struct MONITORINFO
    {
        public int cbSize;
        public RECT rcMonitor;
        public RECT rcWork;
        public int dwFlags;
    }

    [DllImport("user32.dll")]
    private static extern IntPtr MonitorFromWindow(IntPtr hwnd, int flags);

    [DllImport("user32.dll", CharSet = CharSet.Auto)]
    private static extern bool GetMonitorInfo(IntPtr hMonitor, ref MONITORINFO lpmi);
}
