using TdoCut.DesktopHost;

if (args.Length == 0 || args[0] == "--help")
{
    Console.WriteLine("TDO CUT Native C# Host Bridge CLI");
    Console.WriteLine("Usage:");
    Console.WriteLine("  TdoCutHost --validate <project.json>");
    Console.WriteLine("  TdoCutHost --ffmpeg-dry <project.json> <outputDir>");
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
