using System.Globalization;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using System.Xml.Linq;
using TdoCut.DesktopHost;

if (args.Length == 0 || args[0] == "--help")
{
    Console.WriteLine("TDO CUT Native C# Host Bridge CLI");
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
            var outPath = Path.Combine(outDir, $"{clip.Id}.mp4");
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
            Marshal.OffsetOf<TdoCubeLutSummary>(nameof(TdoCubeLutSummary.WarmthShift)) != (nint)16 ||
            Marshal.OffsetOf<TdoMotifFrameMetrics>(nameof(TdoMotifFrameMetrics.Pct)) != (nint)24)
        {
            Console.Error.WriteLine("Self-test failed: P/Invoke struct layout mismatch.");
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
        Console.WriteLine("TdoCutHost self-test OK (Validator + EDL + FCPXML + Inspect + Stabilize + Volume + Atempo + Stereo + Progress + PInvoke + Diff + ClauseBalancer + FFprobe).");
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
