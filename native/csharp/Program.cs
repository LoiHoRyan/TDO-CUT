using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using System.Xml.Linq;
using TdoCut.DesktopHost;

internal static class Program
{
    [DllImport("kernel32.dll")]
    private static extern bool AttachConsole(int dwProcessId);

    [STAThread]
    public static int Main(string[] args)
    {
        if (args.Length == 0 ||
            string.Equals(args[0], "--launch", StringComparison.OrdinalIgnoreCase) ||
            args[0].StartsWith("tdocut://", StringComparison.OrdinalIgnoreCase))
        {
#if TDOCUT_WINDOWS_SHELL
            string? explicitUrl = null;
            string? deepLinkToken = null;
            if (args.Length >= 1 && args[0].StartsWith("tdocut://", StringComparison.OrdinalIgnoreCase))
            {
                var payload = DesktopPersistenceBridge.ParseDeepLinkUri(args[0]);
                if (payload.IsValid && !string.IsNullOrWhiteSpace(payload.Token))
                {
                    deepLinkToken = payload.Token;
                    DesktopPersistenceBridge.HandleProtocolUriAsync(args[0], notifyRunningInstance: false).GetAwaiter().GetResult();
                    if (DesktopPersistenceBridge.TryNotifyRunningDesktopInstanceAsync(payload.Token).GetAwaiter().GetResult())
                    {
                        return 0;
                    }
                }
            }
            else if (args.Length >= 2 && !string.IsNullOrWhiteSpace(args[1]))
            {
                explicitUrl = args[1];
            }
            return TdoCut.DesktopHost.Windows.DesktopShellApplication.Run(explicitUrl, deepLinkToken);
#else
            var paths = DesktopPersistenceBridge.EnsurePersistentDirectories();
            var targetUrl = args.Length >= 2 && !string.IsNullOrWhiteSpace(args[1])
                ? args[1]
                : "https://tdocut.vercel.app/?desktop=1";
            return DesktopPersistenceBridge.LaunchDesktopWebViewShell(targetUrl, paths) ? 0 : 1;
#endif
        }

        if (OperatingSystem.IsWindows() && !Console.IsOutputRedirected)
        {
            AttachConsole(-1);
        }
        try
        {
            Console.OutputEncoding = new UTF8Encoding(false);
            Console.InputEncoding = new UTF8Encoding(false);
        }
        catch
        {
            // Ignore when host process has no standard console handles
        }

        return RunCliCommandAsync(args).GetAwaiter().GetResult();
    }

    private static async Task<int> RunCliCommandAsync(string[] args)
    {
        if (args[0] == "--help")
        {
            Console.WriteLine("TDOCUT Native C# Host Bridge CLI");
            Console.WriteLine("Usage:");
            Console.WriteLine("  TdoCutHost --validate <project.json>");
            Console.WriteLine("  TdoCutHost --ffmpeg-dry <project.json> <outputDir>");
            Console.WriteLine("  TdoCutHost --export-edl <project.json> <fps>");
            Console.WriteLine("  TdoCutHost --export-fcpxml <project.json> [fps]");
            Console.WriteLine("  TdoCutHost --inspect [project.json]");
            Console.WriteLine("  TdoCutHost --chapters <project.json>");
            Console.WriteLine("  TdoCutHost --diff <before.json> <after.json>");
            Console.WriteLine("  TdoCutHost --balance-captions \"<sentence>\"");
            Console.WriteLine("  TdoCutHost --ffprobe <media.mp4>");
            Console.WriteLine("  TdoCutHost --desktop-paths");
            Console.WriteLine("  TdoCutHost --register-protocol [exePath]");
            Console.WriteLine("  TdoCutHost --handle-uri <tdocut://...>");
            Console.WriteLine("  TdoCutHost --launch [url]");
            Console.WriteLine("  TdoCutHost --self-test");
            Console.WriteLine("  TdoCutHost --probe-native");
            return 0;
        }

        switch (args[0])
{
    case "--validate":
    {
        if (args.Length < 2 || !File.Exists(args[1]))
        {
            Console.Error.WriteLine("Error: project JSON file not found.");
            return 2;
        }
        var json = await File.ReadAllTextAsync(args[1]);
        var (_, validation) = HybridProjectValidator.ValidateJson(json);
        Console.WriteLine(
            $"Valid={validation.IsValid} Track0Clips={validation.Track0ClipCount} Duration={validation.TotalDurationSec}s"
        );
        foreach (var err in validation.Errors)
        {
            Console.Error.WriteLine($" - {err}");
        }
        return validation.IsValid ? 0 : 1;
    }

    case "--ffmpeg-dry":
    {
        if (args.Length < 2 || !File.Exists(args[1]))
        {
            Console.Error.WriteLine("Error: project JSON file not found.");
            return 2;
        }
        var outDir = args.Length >= 3 ? args[2] : "./out";
        var json = await File.ReadAllTextAsync(args[1]);
        var (doc, validation) = HybridProjectValidator.ValidateJson(json);
        if (!validation.IsValid || doc is null)
        {
            Console.Error.WriteLine("Validation failed; aborting dry-run.");
            return 1;
        }
        foreach (var clip in doc.Clips.Where(c => c.TrackIndex == 0))
        {
            var rawId = string.IsNullOrWhiteSpace(clip.Id) ? "clip" : clip.Id.Trim();
            var invalidChars = Path.GetInvalidFileNameChars();
            var safeId = new string(rawId.Where(ch => !invalidChars.Contains(ch) && ch != '/' && ch != '\\').ToArray());
            if (string.IsNullOrWhiteSpace(safeId) || safeId is "." or "..") safeId = "clip";
            var outPath = Path.Combine(outDir, $"{safeId}.mp4");
            var cliArgs = FfmpegBatchLauncher.BuildRenderArgs(clip, outPath);
            Console.WriteLine($"ffmpeg {string.Join(' ', cliArgs)}");
        }
        return 0;
    }

    case "--export-edl":
    {
        if (args.Length < 2 || !File.Exists(args[1]))
        {
            Console.Error.WriteLine("Error: project JSON file not found.");
            return 2;
        }
        var fps = args.Length >= 3 && int.TryParse(args[2], out var parsedFps) ? parsedFps : 30;
        if (fps <= 0 || fps > 240)
        {
            Console.Error.WriteLine("Error: fps must be between 1 and 240.");
            return 2;
        }
        var json = await File.ReadAllTextAsync(args[1]);
        var (doc, validation) = HybridProjectValidator.ValidateJson(json);
        if (!validation.IsValid || doc is null)
        {
            Console.Error.WriteLine("Validation failed; aborting EDL export.");
            return 1;
        }
        Console.Write(ManagedEdlExporter.BuildCmx3600Edl(doc, fps));
        return 0;
    }

    case "--export-fcpxml":
    {
        if (args.Length < 2 || !File.Exists(args[1]))
        {
            Console.Error.WriteLine("Error: project JSON file not found.");
            return 2;
        }
        var fps = args.Length >= 3 && int.TryParse(args[2], out var parsedFps) ? parsedFps : 30;
        if (fps <= 0 || fps > 240)
        {
            Console.Error.WriteLine("Error: fps must be between 1 and 240.");
            return 2;
        }
        var json = await File.ReadAllTextAsync(args[1]);
        var (doc, validation) = HybridProjectValidator.ValidateJson(json);
        if (!validation.IsValid || doc is null)
        {
            Console.Error.WriteLine("Validation failed; aborting FCPXML export.");
            return 1;
        }
        Console.WriteLine(ManagedEdlExporter.BuildFcpxml(doc, fps));
        return 0;
    }

    case "--inspect":
    {
        string? projectJson = null;
        if (args.Length >= 2)
        {
            if (!File.Exists(args[1]))
            {
                Console.Error.WriteLine("Error: project JSON file not found.");
                return 2;
            }
            projectJson = await File.ReadAllTextAsync(args[1]);
        }
        var report = HybridDiagnosticInspector.Inspect(projectJson, probeTools: true);
        Console.WriteLine(JsonSerializer.Serialize(report, new JsonSerializerOptions { WriteIndented = true }));
        if (report.Project is not null && !report.Project.IsValid)
        {
            return 1;
        }
        return 0;
    }

    case "--chapters":
    {
        if (args.Length < 2 || !File.Exists(args[1]))
        {
            Console.Error.WriteLine("Error: project JSON file not found.");
            return 2;
        }
        var json = await File.ReadAllTextAsync(args[1]);
        var (doc, validation) = HybridProjectValidator.ValidateJson(json);
        if (!validation.IsValid || doc is null)
        {
            Console.Error.WriteLine("Validation failed; aborting chapters export.");
            return 1;
        }
        Console.Write(ManagedEdlExporter.BuildYouTubeChapters(doc));
        return 0;
    }

    case "--diff":
    {
        if (args.Length < 3 || !File.Exists(args[1]) || !File.Exists(args[2]))
        {
            Console.Error.WriteLine("Error: before and after project JSON files are required.");
            return 2;
        }
        var (beforeDoc, bVal) = HybridProjectValidator.ValidateJson(await File.ReadAllTextAsync(args[1]));
        var (afterDoc, aVal) = HybridProjectValidator.ValidateJson(await File.ReadAllTextAsync(args[2]));
        if (!bVal.IsValid || !aVal.IsValid || beforeDoc is null || afterDoc is null)
        {
            Console.Error.WriteLine("Invalid project JSON for diff.");
            return 1;
        }
        var diff = TimelineDiffCalculator.ComputeDiff(beforeDoc.Clips, afterDoc.Clips);
        Console.WriteLine($"HasChanges={diff.HasChanges} Added={diff.AddedCount} Modified={diff.ModifiedCount} Removed={diff.RemovedCount}");
        foreach (var e in diff.Entries) Console.WriteLine(e.Summary);
        return 0;
    }

    case "--balance-captions":
    {
        var rawText = args.Length >= 2 ? args[1] : "";
        foreach (var clause in CaptionClauseBalancer.SplitIntoBalancedClauses(rawText))
        {
            Console.WriteLine(clause);
        }
        return 0;
    }

    case "--ffprobe":
    {
        if (args.Length < 2)
        {
            Console.Error.WriteLine("Error: media path required.");
            return 2;
        }
        Console.WriteLine($"ffprobe {string.Join(' ', FfmpegBatchLauncher.BuildProbeArgs(args[1]))}");
        return 0;
    }

    case "--self-test":
    {
        var sampleJson = """
            {"id":"p1","name":"SmokeTest","aspectRatio":"16:9","clips":[{"id":"c1","name":"IntroCam.mp4","filePath":"C:/a.mp4","trackIndex":0,"startTime":0,"duration":4,"sourceIn":1,"speed":1,"volume":100,"eqLowDb":4.0,"eqMidDb":2.0,"stabilizeLevel":"most_stable"}]}
            """;
        var (doc, validation) = HybridProjectValidator.ValidateJson(sampleJson);
        if (!validation.IsValid || doc is null || validation.Track0ClipCount != 1)
        {
            Console.Error.WriteLine("Self-test failed: validator error.");
            return 1;
        }
        var edl = ManagedEdlExporter.BuildCmx3600Edl(doc, 30);
        if (!edl.Contains("TITLE: SMOKETEST") || !edl.Contains("00:00:01:00 00:00:05:00 00:00:00:00 00:00:04:00"))
        {
            Console.Error.WriteLine("Self-test failed: EDL output mismatch.");
            return 1;
        }
        var chapters = ManagedEdlExporter.BuildYouTubeChapters(doc);
        if (!chapters.Contains("00:00 IntroCam"))
        {
            Console.Error.WriteLine("Self-test failed: chapters output mismatch.");
            return 1;
        }
        var argsDry = FfmpegBatchLauncher.BuildRenderArgs(doc.Clips[0], "out.mp4");
        if (!argsDry.Contains("-crf") || !argsDry.Contains("-t") || !argsDry.Contains("-af") || !argsDry.Contains("+faststart"))
        {
            Console.Error.WriteLine("Self-test failed: FFmpeg CLI args mismatch.");
            return 1;
        }
        // Verify stereo audio args (-c:a aac -b:a 192k -ac 2 -ar 48000)
        var acIdx = -1;
        var arIdx = -1;
        var vfIdx = -1;
        for (var idx = 0; idx < argsDry.Count - 1; idx++)
        {
            if (argsDry[idx] == "-ac") acIdx = idx;
            if (argsDry[idx] == "-ar") arIdx = idx;
            if (argsDry[idx] == "-vf") vfIdx = idx;
        }
        if (acIdx < 0 || argsDry[acIdx + 1] != "2" || arIdx < 0 || argsDry[arIdx + 1] != "48000")
        {
            Console.Error.WriteLine("Self-test failed: stereo 48kHz audio args missing.");
            return 1;
        }
        // Verify StabilizeLevel crop-stabilize fallback + vidstabtransform path
        if (vfIdx < 0 || !argsDry[vfIdx + 1].Contains("crop=iw/1.12:ih/1.12:(iw-ow)/2:(ih-oh)/2", StringComparison.Ordinal))
        {
            Console.Error.WriteLine("Self-test failed: StabilizeLevel crop fallback missing in -vf.");
            return 1;
        }
        var argsVidStab = FfmpegBatchLauncher.BuildRenderArgs(doc.Clips[0], "out.mp4", vidstabTransformPath: "C:/tmp/transforms.trf");
        var vfStabIdx = argsVidStab.ToList().IndexOf("-vf");
        if (vfStabIdx < 0 || !argsVidStab[vfStabIdx + 1].Contains("vidstabtransform=input='C\\:/tmp/transforms.trf'", StringComparison.Ordinal))
        {
            Console.Error.WriteLine("Self-test failed: vidstabtransform filter mismatch.");
            return 1;
        }
        // Verify Volume + chained atempo filters for <0.5 and >2.0 speeds
        var slowClip = new TdoClipRecord
        {
            Id = "slow1",
            Name = "Slow.mp4",
            FilePath = "C:/slow.mp4",
            TrackIndex = 0,
            StartTime = 0,
            Duration = 4,
            Speed = 0.25,
            Volume = 50
        };
        var slowArgs = FfmpegBatchLauncher.BuildRenderArgs(slowClip, "slow_out.mp4");
        var slowAfIdx = slowArgs.ToList().IndexOf("-af");
        if (slowAfIdx < 0 ||
            !slowArgs[slowAfIdx + 1].Contains("atempo=0.5,atempo=0.5", StringComparison.Ordinal) ||
            !slowArgs[slowAfIdx + 1].Contains("volume=0.5", StringComparison.Ordinal))
        {
            Console.Error.WriteLine("Self-test failed: slow atempo/volume chain mismatch.");
            return 1;
        }
        var fastClip = new TdoClipRecord
        {
            Id = "fast1",
            Name = "Fast.mp4",
            FilePath = "C:/fast.mp4",
            TrackIndex = 0,
            StartTime = 0,
            Duration = 2,
            Speed = 3.5,
            Volume = 150
        };
        var fastArgs = FfmpegBatchLauncher.BuildRenderArgs(fastClip, "fast_out.mp4");
        var fastAfIdx = fastArgs.ToList().IndexOf("-af");
        if (fastAfIdx < 0 ||
            !fastArgs[fastAfIdx + 1].Contains("atempo=2.0,atempo=1.75", StringComparison.Ordinal) ||
            !fastArgs[fastAfIdx + 1].Contains("volume=1.5", StringComparison.Ordinal))
        {
            Console.Error.WriteLine("Self-test failed: fast atempo/volume chain mismatch.");
            return 1;
        }
        foreach (var testSpeed in new[] { 0.25, 0.3, 0.45, 0.75, 1.5, 2.5, 3.5, 4.0 })
        {
            var stages = FfmpegBatchLauncher.BuildAtempoFilters(testSpeed);
            if (stages.Count == 0)
            {
                Console.Error.WriteLine($"Self-test failed: expected atempo stages for {testSpeed}x.");
                return 1;
            }
            double product = 1.0;
            foreach (var stage in stages)
            {
                if (!stage.StartsWith("atempo=", StringComparison.Ordinal) ||
                    !double.TryParse(stage["atempo=".Length..], NumberStyles.Float, CultureInfo.InvariantCulture, out var factor) ||
                    factor < 0.5 - 1e-6 || factor > 2.0 + 1e-6)
                {
                    Console.Error.WriteLine($"Self-test failed: invalid atempo stage '{stage}' for {testSpeed}x.");
                    return 1;
                }
                product *= factor;
            }
            if (Math.Abs(product - testSpeed) > 0.01)
            {
                Console.Error.WriteLine($"Self-test failed: atempo product {product} != {testSpeed}.");
                return 1;
            }
        }
        // Verify FFmpeg stderr progress parser + async stream drainer
        var progressTimes = new List<double>();
        var fakeStderr = "frame= 30 fps=30 time=00:00:01.00 bitrate=500kbits/s\rframe= 75 fps=30 time=00:01:23.45 speed=2.0x\n";
        using (var ms = new MemoryStream(Encoding.UTF8.GetBytes(fakeStderr)))
        using (var sr = new StreamReader(ms, Encoding.UTF8))
        {
            await FfmpegBatchLauncher.DrainStderrWithProgressAsync(sr, t => progressTimes.Add(t));
        }
        if (progressTimes.Count != 2 || Math.Abs(progressTimes[0] - 1.0) > 1e-4 || Math.Abs(progressTimes[1] - 83.45) > 1e-4)
        {
            Console.Error.WriteLine("Self-test failed: stderr time=HH:MM:SS.xx progress parser mismatch.");
            return 1;
        }
        // Verify FCPXML valid XML emission with Track 0 + Track 1 + Track 2
        var multiTrackJson = """
            {"id":"p2","name":"Cut & Grade","aspectRatio":"16:9","clips":[
              {"id":"c1","name":"IntroCam.mp4","filePath":"C:/a & b.mp4","trackIndex":0,"startTime":0,"duration":4,"sourceIn":1,"speed":1.5,"volume":100},
              {"id":"a1","name":"BGM.wav","filePath":"C:/bgm.wav","trackIndex":1,"startTime":0.5,"duration":3.5,"sourceIn":0,"speed":1,"volume":80},
              {"id":"s1","name":"Sub1","filePath":"","trackIndex":2,"startTime":0,"duration":2,"subtitleText":"Hello <TDO> & Cut"}
            ]}
            """;
        var (multiDoc, multiVal) = HybridProjectValidator.ValidateJson(multiTrackJson);
        if (!multiVal.IsValid || multiDoc is null)
        {
            Console.Error.WriteLine("Self-test failed: multi-track project validation failed.");
            return 1;
        }
        var fcpxml = ManagedEdlExporter.BuildFcpxml(multiDoc, 30);
        var xdoc = XDocument.Parse(fcpxml);
        if (xdoc.Root?.Name.LocalName != "fcpxml" ||
            xdoc.Root.Attribute("version")?.Value != "1.10" ||
            !xdoc.Descendants("asset").Any() ||
            !xdoc.Descendants("asset-clip").Any() ||
            !xdoc.Descendants("title").Any())
        {
            Console.Error.WriteLine("Self-test failed: FCPXML structure invalid.");
            return 1;
        }
        // Verify --inspect JSON diagnostic output
        var inspectJson = HybridDiagnosticInspector.BuildInspectJson(multiTrackJson, probeTools: false);
        using (var jdoc = JsonDocument.Parse(inspectJson))
        {
            var root = jdoc.RootElement;
            if (!root.TryGetProperty("host", out _) ||
                !root.TryGetProperty("project", out var projEl) ||
                !projEl.GetProperty("isValid").GetBoolean() ||
                projEl.GetProperty("clipCount").GetInt32() != 3)
            {
                Console.Error.WriteLine("Self-test failed: --inspect JSON diagnostic schema mismatch.");
                return 1;
            }
        }
        // Verify P/Invoke struct marshaling layouts and synced method signatures
        if (Marshal.SizeOf<TdoCropPayload>() != 32 ||
            Marshal.SizeOf<TdoCubeLutSummary>() != 40 ||
            Marshal.SizeOf<TdoMotifFrameMetrics>() != 32 ||
            Marshal.SizeOf<TdoVideoScopeSummary>() != 88 ||
            Marshal.OffsetOf<TdoCubeLutSummary>(nameof(TdoCubeLutSummary.WarmthShift)) != (nint)16 ||
            Marshal.OffsetOf<TdoMotifFrameMetrics>(nameof(TdoMotifFrameMetrics.Pct)) != (nint)24 ||
            Marshal.OffsetOf<TdoVideoScopeSummary>(nameof(TdoVideoScopeSummary.MeanLuma)) != (nint)8)
        {
            Console.Error.WriteLine("Self-test failed: P/Invoke struct layout mismatch.");
            return 1;
        }

        var scopeFrame = new byte[]
        {
            128, 128, 128, 255,
            128, 128, 128, 255,
            255, 255, 255, 255,
            4, 4, 4, 255,
        };
        var scopeHist = new uint[256];
        var scopeSummary = VideoScopeAnalyzer.AnalyzeRgbaManaged(scopeFrame, 2, 2, scopeHist);
        if (scopeSummary.Valid != 1 ||
            scopeSummary.PixelCount != 4 ||
            Math.Abs(scopeSummary.BroadcastLegalPct - 50.0) > 1e-3 ||
            Math.Abs(scopeSummary.ClippedWhitePct - 25.0) > 1e-3 ||
            Math.Abs(scopeSummary.CrushedBlackPct - 25.0) > 1e-3 ||
            scopeHist[128] != 2)
        {
            Console.Error.WriteLine("Self-test failed: VideoScopeAnalyzer.AnalyzeRgbaManaged mismatch.");
            return 1;
        }
        var interopType = typeof(NativeCppCoreInterop);
        var requiredInteropMethods = new (string Name, int ParamCount)[]
        {
            (nameof(NativeCppCoreInterop.CoreEngine_ApplyDeterministicGrain), 5),
            (nameof(NativeCppCoreInterop.CoreEngine_ApplyAlphaEdgeFeather), 5),
            (nameof(NativeCppCoreInterop.CoreEngine_ApplyBiquadEq3Band), 7),
            (nameof(NativeCppCoreInterop.CoreEngine_ApplyCubeLutRgba), 6),
            (nameof(NativeCppCoreInterop.CoreEngine_ApplyColorGradeRgba), 8),
            (nameof(NativeCppCoreInterop.CoreEngine_ApplyBoxBlurRgba), 4),
            (nameof(NativeCppCoreInterop.CoreEngine_ApplySharpenRgba), 4),
            (nameof(NativeCppCoreInterop.CoreEngine_ApplyFullCubeLutRgba), 5),
            (nameof(NativeCppCoreInterop.CoreEngine_AnalyzeRgbaScopes), 4),
        };
        foreach (var (mName, pCount) in requiredInteropMethods)
        {
            var mi = interopType.GetMethod(mName);
            if (mi is null || mi.GetParameters().Length != pCount)
            {
                Console.Error.WriteLine($"Self-test failed: missing or mismatched P/Invoke signature {mName} (expected {pCount} params).");
                return 1;
            }
        }
        if (Math.Abs(FfmpegBatchLauncher.ComputeStabilizeZoomFactor(doc.Clips[0].StabilizeLevel) - 1.12) > 0.001)
        {
            Console.Error.WriteLine("Self-test failed: stabilize zoom mismatch.");
            return 1;
        }
        var diffCheck = TimelineDiffCalculator.ComputeDiff(
            doc.Clips,
            new[] { new TdoClipRecord { Id = "c1", Name = "IntroCam.mp4", StartTime = 0, Duration = 2.5, Speed = 1.0 } });
        if (!diffCheck.HasChanges || diffCheck.ModifiedCount != 1)
        {
            Console.Error.WriteLine("Self-test failed: TimelineDiffCalculator mismatch.");
            return 1;
        }
        var balanced = CaptionClauseBalancer.SplitIntoBalancedClauses(
            "Today we examine frame accurate rendering and smart audio ducking curves on desktop."
        );
        if (balanced.Count < 2)
        {
            Console.Error.WriteLine("Self-test failed: CaptionClauseBalancer split count mismatch.");
            return 1;
        }
        if (!FfmpegBatchLauncher.BuildProbeArgs("in.mp4").Contains("-show_streams"))
        {
            Console.Error.WriteLine("Self-test failed: FFprobe args mismatch.");
            return 1;
        }

        // 1) Verify TimecodeCalculator (NDF, 29.97 DF, rounding, duration formatting)
        var ndf1800 = TimecodeCalculator.FramesToTimecode(1800, TimecodeRate.Fps30);
        if (ndf1800.ToString() != "00:01:00:00" || TimecodeCalculator.TimecodeToFrames(ndf1800) != 1800)
        {
            Console.Error.WriteLine("Self-test failed: NDF 30fps timecode mismatch.");
            return 1;
        }
        var df1799 = TimecodeCalculator.FramesToTimecode(1799, TimecodeRate.Fps2997Drop);
        var df1800 = TimecodeCalculator.FramesToTimecode(1800, TimecodeRate.Fps2997Drop);
        var df17982 = TimecodeCalculator.FramesToTimecode(17982, TimecodeRate.Fps2997Drop);
        if (df1799.ToString() != "00:00:59;29" ||
            df1800.ToString() != "00:01:00;02" ||
            df17982.ToString() != "00:10:00;00" ||
            TimecodeCalculator.TimecodeToFrames(df1800) != 1800 ||
            TimecodeCalculator.TimecodeToFrames(df17982) != 17982)
        {
            Console.Error.WriteLine("Self-test failed: 29.97 DF timecode mismatch.");
            return 1;
        }
        if (TimecodeCalculator.TryParseTimecode("00:01:00;00", TimecodeRate.Fps2997Drop, out _, out _))
        {
            Console.Error.WriteLine("Self-test failed: invalid dropped frame 00:01:00;00 should be rejected.");
            return 1;
        }
        if (TimecodeCalculator.RoundSecondsToFrames(1.01, TimecodeRate.Fps30, TimecodeRoundingMode.Floor) != 30 ||
            TimecodeCalculator.RoundSecondsToFrames(1.01, TimecodeRate.Fps30, TimecodeRoundingMode.Ceiling) != 31 ||
            TimecodeCalculator.FormatDuration(3661.25, TimecodeDurationStyle.ClockWithMs) != "01:01:01.250")
        {
            Console.Error.WriteLine("Self-test failed: TimecodeCalculator rounding or duration format mismatch.");
            return 1;
        }

        // 2) Verify SubtitleSerializer (SRT, WebVTT, bilingual ASS, validation & overlap sanitization)
        var rawCues = new[]
        {
            new SubtitleCue(1, 0.0, 2.5, "Xin chao cac ban", "Hello everyone", "Host"),
            new SubtitleCue(2, 2.0, 4.0, "Hom nay chung ta dung video", "Today we edit video", "Host")
        };
        var preIssues = SubtitleSerializer.ValidateCues(rawCues);
        if (!preIssues.Any(i => i.Code == "TIMELINE_OVERLAP"))
        {
            Console.Error.WriteLine("Self-test failed: SubtitleSerializer did not detect cue overlap.");
            return 1;
        }
        var sanitizedCues = SubtitleSerializer.SanitizeCues(rawCues);
        if (SubtitleSerializer.ValidateCues(sanitizedCues).Count != 0 || sanitizedCues[0].EndTimeSec > sanitizedCues[1].StartTimeSec)
        {
            Console.Error.WriteLine("Self-test failed: SubtitleSerializer overlap sanitization failed.");
            return 1;
        }
        var srtText = SubtitleSerializer.SerializeSrt(sanitizedCues, sanitize: false);
        var srtParsed = SubtitleSerializer.ParseSrt(srtText);
        var vttText = SubtitleSerializer.SerializeWebVtt(sanitizedCues, sanitize: false);
        var vttParsed = SubtitleSerializer.ParseWebVtt(vttText);
        var assText = SubtitleSerializer.SerializeAssBilingual(sanitizedCues, sanitize: false);
        var assParsed = SubtitleSerializer.ParseAss(assText);
        if (srtParsed.Count != 2 || srtParsed[0].SecondaryText != "Hello everyone" ||
            vttParsed.Count != 2 || vttParsed[1].PrimaryText != "Hom nay chung ta dung video" ||
            assParsed.Count != 2 || assParsed[0].SecondaryText != "Hello everyone" || assParsed[0].Speaker != "Host")
        {
            Console.Error.WriteLine("Self-test failed: SubtitleSerializer round-trip mismatch.");
            return 1;
        }

        // 3) Verify MediaProbeParser (ffprobe JSON, rational FPS, pixel format, rotation matrix, HDR metadata)
        var rationalOk = MediaProbeParser.ParseRational("30000/1001");
        var rationalBad = MediaProbeParser.ParseRational("0/0");
        if (!rationalOk.IsValid || rationalOk.Numerator != 30000 || rationalOk.Denominator != 1001 ||
            Math.Abs(rationalOk.Value - 29.97002997) > 1e-6 || rationalBad.IsValid)
        {
            Console.Error.WriteLine("Self-test failed: MediaProbeParser rational FPS parse mismatch.");
            return 1;
        }
        var sampleProbeJson = """
            {
              "format": { "format_name": "mov,mp4,m4a,3gp,3g2,mj2", "format_long_name": "QuickTime / MOV", "duration": "12.500", "size": "15728640", "bit_rate": "10066329" },
              "streams": [
                {
                  "index": 0, "codec_type": "video", "codec_name": "hevc", "profile": "Main 10",
                  "width": 3840, "height": 2160, "pix_fmt": "yuv420p10le",
                  "r_frame_rate": "30000/1001", "avg_frame_rate": "30000/1001",
                  "color_space": "bt2020nc", "color_transfer": "smpte2084", "color_primaries": "bt2020", "color_range": "tv",
                  "side_data_list": [
                    { "side_data_type": "Display Matrix", "rotation": -90 },
                    { "side_data_type": "Content light level metadata", "max_content": 1000, "max_average": 400 }
                  ]
                },
                {
                  "index": 1, "codec_type": "audio", "codec_name": "aac",
                  "sample_rate": "48000", "channels": 2, "channel_layout": "stereo", "sample_fmt": "fltp",
                  "tags": { "language": "vi" }, "disposition": { "default": 1 }
                }
              ]
            }
            """;
        var probed = MediaProbeParser.ParseFfprobeJson(sampleProbeJson);
        if (probed.PrimaryVideo is null || probed.PrimaryAudio is null ||
            probed.PrimaryVideo.Rotation.AngleDegrees != 270 ||
            !probed.PrimaryVideo.Rotation.IsRotated90Or270 ||
            probed.PrimaryVideo.DisplayWidth != 2160 ||
            probed.PrimaryVideo.DisplayHeight != 3840 ||
            !probed.PrimaryVideo.Hdr.IsHdr ||
            probed.PrimaryVideo.Hdr.Format != "HDR10" ||
            probed.PrimaryVideo.Hdr.BitDepth != 10 ||
            probed.PrimaryVideo.Hdr.MaxContentLightLevel != 1000 ||
            probed.PrimaryAudio.SampleRateHz != 48000 ||
            probed.PrimaryAudio.Language != "vi")
        {
            Console.Error.WriteLine("Self-test failed: MediaProbeParser stream/rotation/HDR mismatch.");
            return 1;
        }

        // 4) Verify RenderPresetCatalog (5 platform presets + validation + FFmpeg args)
        var allPresets = RenderPresetCatalog.GetAllPresets();
        if (allPresets.Count < 5 || allPresets.Any(p => !RenderPresetCatalog.ValidatePreset(p).IsValid))
        {
            Console.Error.WriteLine("Self-test failed: RenderPresetCatalog built-in presets validation failed.");
            return 1;
        }
        var proResPreset = RenderPresetCatalog.GetByPlatform(DeliveryPlatform.ArchiveProRes);
        var invalidProRes = proResPreset with { Container = "mp4", GopSizeFrames = 30 };
        var invalidPresetCheck = RenderPresetCatalog.ValidatePreset(invalidProRes);
        if (invalidPresetCheck.IsValid || !invalidPresetCheck.Issues.Any(i => i.Code == "CONTAINER_CODEC_MISMATCH"))
        {
            Console.Error.WriteLine("Self-test failed: RenderPresetCatalog failed to flag invalid ProRes container.");
            return 1;
        }
        var tiktokArgs = RenderPresetCatalog.BuildFfmpegArgs(
            RenderPresetCatalog.GetByPlatform(DeliveryPlatform.TikTokShortsVertical),
            "in.mp4",
            "tiktok.mp4");
        if (!tiktokArgs.Contains("+faststart") || !tiktokArgs.Contains("libx264"))
        {
            Console.Error.WriteLine("Self-test failed: RenderPresetCatalog FFmpeg args mismatch.");
            return 1;
        }

        // 5) Verify TimelineAuditReport (Track 0 gaps/overlaps, out-of-range trims, muted primary dialog, JSON summary)
        var auditProject = new TdoProjectDocument
        {
            Id = "audit1",
            Name = "AuditSample",
            AspectRatio = "16:9",
            Clips = new List<TdoClipRecord>
            {
                new() { Id = "c1", Name = "Intro.mp4", FilePath = "C:/media/intro.mp4", TrackIndex = 0, StartTime = 0.0, Duration = 2.0, SourceIn = 0.0, Speed = 1.0, Volume = 0 },
                new() { Id = "c2", Name = "Body.mp4", FilePath = "C:/media/body.mp4", TrackIndex = 0, StartTime = 3.5, Duration = 3.0, SourceIn = 8.0, Speed = 1.0, Volume = 100 },
                new() { Id = "c3", Name = "Outro.mp4", FilePath = "C:/media/outro.mp4", TrackIndex = 0, StartTime = 5.5, Duration = 2.0, SourceIn = 0.0, Speed = 1.0, Volume = 100 }
            }
        };
        var sourceDurations = new Dictionary<string, double>
        {
            ["C:/media/intro.mp4"] = 10.0,
            ["C:/media/body.mp4"] = 10.0,
            ["C:/media/outro.mp4"] = 10.0
        };
        var auditSummary = TimelineAuditReport.Audit(auditProject, sourceDurations);
        var auditJson = TimelineAuditReport.SerializeSummaryJson(auditSummary);
        using (var auditDoc = JsonDocument.Parse(auditJson))
        {
            var root = auditDoc.RootElement;
            if (root.GetProperty("status").GetString() != "fail" ||
                root.GetProperty("track0GapCount").GetInt32() != 1 ||
                root.GetProperty("track0OverlapCount").GetInt32() != 1 ||
                root.GetProperty("outOfRangeTrimCount").GetInt32() != 1 ||
                root.GetProperty("mutedPrimaryDialogCount").GetInt32() != 1)
            {
                Console.Error.WriteLine("Self-test failed: TimelineAuditReport JSON summary mismatch.");
                return 1;
            }
        }

        var splitIntervals = ProjectBatchPlanner.PlanEqualSplitIntervals(0.0, 28.5, 10);
        if (splitIntervals.Count != 10 || Math.Abs(splitIntervals.Sum(s => s.DurationSec) - 28.5) > 0.05)
        {
            Console.Error.WriteLine("Self-test failed: ProjectBatchPlanner.PlanEqualSplitIntervals mismatch.");
            return 1;
        }

        var overlapInputs = new List<TdoClipRecord>
        {
            new() { Id = "v1", TrackIndex = 0, StartTime = 0.0, Duration = 3.0 },
            new() { Id = "v2", TrackIndex = 0, StartTime = 2.5, Duration = 2.0 },
            new() { Id = "t1", TrackIndex = 2, StartTime = 1.0, Duration = 1.5 },
            new() { Id = "t2", TrackIndex = 2, StartTime = 2.0, Duration = 1.0 }
        };
        var resolvedOverlaps = ProjectBatchPlanner.ResolveSameTrackOverlaps(overlapInputs, minGapSec: 0.05);
        if (resolvedOverlaps.Count != 4 ||
            !resolvedOverlaps[1].WasShifted ||
            Math.Abs(resolvedOverlaps[1].ResolvedStartTimeSec - 3.05) > 1e-3 ||
            !resolvedOverlaps[3].WasShifted ||
            Math.Abs(resolvedOverlaps[3].ResolvedStartTimeSec - 2.55) > 1e-3)
        {
            Console.Error.WriteLine("Self-test failed: ProjectBatchPlanner.ResolveSameTrackOverlaps mismatch.");
            return 1;
        }

        var vfxScreenFilter = FfmpegBatchLauncher.BuildVfxCompositeFiltergraph("screen", 0.9, 1080, 1920);
        if (!vfxScreenFilter.Contains("blend=all_mode=screen") || !vfxScreenFilter.Contains("1080:1920"))
        {
            Console.Error.WriteLine("Self-test failed: FfmpegBatchLauncher.BuildVfxCompositeFiltergraph mismatch.");
            return 1;
        }

        // 6) Verify DesktopPersistenceBridge paths + tdocut:// deep link parser
        var desktopPaths = DesktopPersistenceBridge.ResolvePaths(
            localAppDataOverride: Path.Combine(Path.GetTempPath(), "tdocut_test_local"),
            videosRootOverride: Path.Combine(Path.GetTempPath(), "tdocut_test_videos")
        );
        if (!desktopPaths.UserDataFolder.EndsWith(Path.Combine("TDOCUT", "UserData"), StringComparison.OrdinalIgnoreCase) ||
            !desktopPaths.ProjectsDir.EndsWith(Path.Combine("TDOCUT", "Projects"), StringComparison.OrdinalIgnoreCase) ||
            !desktopPaths.ExportsDir.EndsWith(Path.Combine("TDOCUT", "Exports"), StringComparison.OrdinalIgnoreCase))
        {
            Console.Error.WriteLine("Self-test failed: DesktopPersistenceBridge path resolution mismatch.");
            return 1;
        }
        var validDeepLink = DesktopPersistenceBridge.ParseDeepLinkUri("tdocut://auth?token=tok_live_987&state=ok");
        var invalidDeepLink = DesktopPersistenceBridge.ParseDeepLinkUri("https://example.com/auth?token=tok");
        if (!validDeepLink.IsValid || validDeepLink.Action != "auth" || validDeepLink.Token != "tok_live_987" || invalidDeepLink.IsValid)
        {
            Console.Error.WriteLine("Self-test failed: DesktopPersistenceBridge deep link parsing mismatch.");
            return 1;
        }
        var (_, engineBin, enginePy) = DesktopPersistenceBridge.ResolveEngineDirectories(desktopPaths);
        if (!engineBin.EndsWith(Path.Combine("engine", "bin"), StringComparison.OrdinalIgnoreCase) ||
            !enginePy.EndsWith(Path.Combine("engine", "python"), StringComparison.OrdinalIgnoreCase) ||
            !DesktopPersistenceBridge.IsTrustedEnginePackUrl("https://github.com/LoiHoRyan/TDO-CUT/releases/download/v1.0.0/TDOCUT-Engine-Pack-win-x64.zip") ||
            DesktopPersistenceBridge.IsTrustedEnginePackUrl("http://evil.example.com/pack.zip"))
        {
            Console.Error.WriteLine("Self-test failed: DesktopPersistenceBridge engine pack check failed.");
            return 1;
        }

        Console.WriteLine("TdoCutHost self-test OK (Validator + EDL + FCPXML + Inspect + Stabilize + Volume + Atempo + Stereo + Progress + PInvoke + Diff + ClauseBalancer + FFprobe + Timecode + Subtitle + MediaProbe + RenderPreset + TimelineAudit + VideoScopes + VfxComposite + DesktopPersistence).");
        return 0;
    }

    case "--desktop-paths":
    {
        var paths = DesktopPersistenceBridge.EnsurePersistentDirectories();
        Console.WriteLine(JsonSerializer.Serialize(paths, new JsonSerializerOptions { WriteIndented = true }));
        return 0;
    }

    case "--register-protocol":
    {
        var exeOverride = args.Length >= 2 ? args[1] : null;
        var (ok, msg) = DesktopPersistenceBridge.RegisterWindowsUrlProtocol(exeOverride);
        Console.WriteLine(msg);
        return ok ? 0 : 1;
    }

    case "--handle-uri":
    {
        if (args.Length < 2 || string.IsNullOrWhiteSpace(args[1]))
        {
            Console.Error.WriteLine("Usage: TdoCutHost --handle-uri <tdocut://...>");
            return 2;
        }
        var payload = DesktopPersistenceBridge.ParseDeepLinkUri(args[1]);
        var handled = await DesktopPersistenceBridge.HandleProtocolUriAsync(args[1], notifyRunningInstance: false);
        if (!handled)
        {
            Console.Error.WriteLine("Invalid tdocut:// URI payload.");
            return 1;
        }
        Console.WriteLine("Handled tdocut:// protocol callback.");
#if TDOCUT_WINDOWS_SHELL
        if (!string.IsNullOrWhiteSpace(payload.Token))
        {
            var notifiedExisting = await DesktopPersistenceBridge.TryNotifyRunningDesktopInstanceAsync(payload.Token);
            if (!notifiedExisting && !Console.IsOutputRedirected)
            {
                return TdoCut.DesktopHost.Windows.DesktopShellApplication.Run(null, payload.Token);
            }
        }
#endif
        return 0;
    }

    case "--probe-native":
    {
        try
        {
            var ok = NativeCppCoreInterop.CoreEngine_InitGpuContext(1920, 1080, 30.0);
            Console.WriteLine($"NativeCppCoreInterop initialized={ok == 1}");
        }
        catch (DllNotFoundException)
        {
            Console.WriteLine("Native shared library tdocut_core_engine not built yet (managed host OK).");
        }
        return 0;
    }

    default:
        Console.Error.WriteLine($"Unknown option: {args[0]}");
        return 2;
        }
    }
}
