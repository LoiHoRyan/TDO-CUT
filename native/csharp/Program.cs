using TdoCut.DesktopHost;

if (args.Length == 0 || args[0] == "--help")
{
    Console.WriteLine("TDO CUT Native C# Host Bridge CLI");
    Console.WriteLine("Usage:");
    Console.WriteLine("  TdoCutHost --validate <project.json>");
    Console.WriteLine("  TdoCutHost --ffmpeg-dry <project.json> <outputDir>");
    Console.WriteLine("  TdoCutHost --export-edl <project.json> <fps>");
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
        Console.WriteLine("TdoCutHost self-test OK (Validator + EDL + Chapters + EQ + Faststart + Diff + ClauseBalancer + FFprobe).");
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
