using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace TdoCut.DesktopHost;

[StructLayout(LayoutKind.Sequential)]
public struct TdoCropPayload
{
    public double Left;
    public double Top;
    public double Width;
    public double Height;
}

[StructLayout(LayoutKind.Sequential)]
public struct TdoCubeLutSummary
{
    public int Valid;
    public int LutSize;
    public int EntryCount;
    public double WarmthShift;
    public double BrightnessShift;
    public double ContrastShift;
}

public static class NativeCppCoreInterop
{
    private const string EngineLib = "tdocut_core_engine";

    [DllImport(EngineLib, CallingConvention = CallingConvention.Cdecl)]
    public static extern int CoreEngine_InitGpuContext(int width, int height, double fps);

    [DllImport(EngineLib, CallingConvention = CallingConvention.Cdecl)]
    public static extern void CoreEngine_SeekPlayhead(double timeSeconds);

    [DllImport(EngineLib, CallingConvention = CallingConvention.Cdecl, CharSet = CharSet.Ansi)]
    public static extern int CoreEngine_UpdateClipCrop(string clipId, TdoCropPayload crop);

    [DllImport(EngineLib, CallingConvention = CallingConvention.Cdecl)]
    public static extern double CoreEngine_DetectSceneCutHistogram(
        byte[] frameA,
        byte[] frameB,
        int width,
        int height);

    [DllImport(EngineLib, CallingConvention = CallingConvention.Cdecl)]
    public static extern int CoreEngine_ApplyChromaKeyRgba(
        byte[] rgba,
        int width,
        int height,
        int targetColor,
        int tolerance);

    [DllImport(EngineLib, CallingConvention = CallingConvention.Cdecl, CharSet = CharSet.Ansi)]
    public static extern TdoCubeLutSummary CoreEngine_ParseCubeLut(string cubeText);

    [DllImport(EngineLib, CallingConvention = CallingConvention.Cdecl)]
    public static extern double CoreEngine_ComputeRmsDbfs(float[] pcm, int sampleCount);

    [DllImport(EngineLib, CallingConvention = CallingConvention.Cdecl)]
    public static extern double CoreEngine_ComputeLaplacianSharpness(
        byte[] rgba,
        int width,
        int height);

    [DllImport(EngineLib, CallingConvention = CallingConvention.Cdecl)]
    public static extern int CoreEngine_ApplyCubeLutRgba(
        byte[] rgba,
        int width,
        int height,
        float[] lutRgb,
        int lutSize,
        double intensity);

    [DllImport(EngineLib, CallingConvention = CallingConvention.Cdecl)]
    public static extern nint CoreEngine_CloneBuffer(byte[] src, int byteLen);

    [DllImport(EngineLib, CallingConvention = CallingConvention.Cdecl)]
    public static extern void CoreEngine_FreeBuffer(nint ptr);
}

public sealed class TdoClipRecord
{
    [JsonPropertyName("id")]
    public string Id { get; set; } = string.Empty;

    [JsonPropertyName("name")]
    public string Name { get; set; } = string.Empty;

    [JsonPropertyName("filePath")]
    public string FilePath { get; set; } = string.Empty;

    [JsonPropertyName("trackIndex")]
    public int TrackIndex { get; set; }

    [JsonPropertyName("startTime")]
    public double StartTime { get; set; }

    [JsonPropertyName("duration")]
    public double Duration { get; set; }

    [JsonPropertyName("sourceIn")]
    public double SourceIn { get; set; }

    [JsonPropertyName("speed")]
    public double Speed { get; set; } = 1.0;

    [JsonPropertyName("volume")]
    public int Volume { get; set; } = 100;
}

public sealed class TdoProjectDocument
{
    [JsonPropertyName("id")]
    public string Id { get; set; } = string.Empty;

    [JsonPropertyName("name")]
    public string Name { get; set; } = "Dự án 1";

    [JsonPropertyName("aspectRatio")]
    public string AspectRatio { get; set; } = "16:9";

    [JsonPropertyName("clips")]
    public List<TdoClipRecord> Clips { get; set; } = new();
}

public sealed record ProjectValidationResult(
    bool IsValid,
    IReadOnlyList<string> Errors,
    double TotalDurationSec,
    int Track0ClipCount
);

public static class HybridProjectValidator
{
    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        PropertyNameCaseInsensitive = true
    };

    public static (TdoProjectDocument? Doc, ProjectValidationResult Validation) ValidateJson(string jsonText)
    {
        var errors = new List<string>();
        if (string.IsNullOrWhiteSpace(jsonText))
        {
            return (null, new ProjectValidationResult(false, new[] { "Project JSON is empty." }, 0, 0));
        }

        TdoProjectDocument? doc;
        try
        {
            doc = JsonSerializer.Deserialize<TdoProjectDocument>(jsonText, JsonOpts);
        }
        catch (JsonException ex)
        {
            return (null, new ProjectValidationResult(false, new[] { $"Invalid JSON: {ex.Message}" }, 0, 0));
        }

        if (doc is null)
        {
            return (null, new ProjectValidationResult(false, new[] { "Parsed document was null." }, 0, 0));
        }

        if (string.IsNullOrWhiteSpace(doc.Name))
        {
            errors.Add("Project name is required.");
        }

        double totalDur = 0;
        int track0Count = 0;
        var seenIds = new HashSet<string>(StringComparer.Ordinal);

        foreach (var clip in doc.Clips)
        {
            if (string.IsNullOrWhiteSpace(clip.Id) || !seenIds.Add(clip.Id))
            {
                errors.Add($"Duplicate or missing clip id: '{clip.Id}'.");
            }
            if (clip.StartTime < 0)
            {
                errors.Add($"Clip '{clip.Id}' has negative startTime ({clip.StartTime}).");
            }
            if (clip.Duration <= 0)
            {
                errors.Add($"Clip '{clip.Id}' must have positive duration ({clip.Duration}).");
            }
            if (clip.Speed < 0.25 || clip.Speed > 4.0)
            {
                errors.Add($"Clip '{clip.Id}' speed {clip.Speed}x is out of valid range [0.25 .. 4.0].");
            }
            if (clip.TrackIndex == 0) track0Count++;
            totalDur = Math.Max(totalDur, clip.StartTime + Math.Max(0, clip.Duration));
        }

        return (doc, new ProjectValidationResult(errors.Count == 0, errors, Math.Round(totalDur, 3), track0Count));
    }
}

public static class FfmpegBatchLauncher
{
    public static IReadOnlyList<string> BuildRenderArgs(
        TdoClipRecord clip,
        string outputPath,
        int width = 1920,
        int height = 1080,
        int fps = 30)
    {
        var safeSpeed = Math.Clamp(clip.Speed <= 0 ? 1.0 : clip.Speed, 0.25, 4.0);
        var invSpeed = (1.0 / safeSpeed).ToString("0.####", System.Globalization.CultureInfo.InvariantCulture);
        var ss = Math.Max(0, clip.SourceIn).ToString("0.###", System.Globalization.CultureInfo.InvariantCulture);
        var t = Math.Max(0.2, clip.Duration).ToString("0.###", System.Globalization.CultureInfo.InvariantCulture);
        var vf = $"setpts={invSpeed}*PTS,fps={fps},scale={width}:{height}:force_original_aspect_ratio=decrease,pad={width}:{height}:(ow-iw)/2:(oh-ih)/2:black";

        return new[]
        {
            "-y",
            "-ss", ss,
            "-i", clip.FilePath,
            "-vf", vf,
            "-t", t,
            "-c:v", "libx264",
            "-preset", "medium",
            "-crf", "18",
            "-pix_fmt", "yuv420p",
            "-c:a", "aac",
            "-b:a", "192k",
            outputPath
        };
    }

    public static async Task<int> ExecuteFfmpegAsync(
        IReadOnlyList<string> args,
        CancellationToken ct = default)
    {
        var psi = new ProcessStartInfo
        {
            FileName = "ffmpeg",
            UseShellExecute = false,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            CreateNoWindow = true,
        };
        foreach (var a in args)
        {
            psi.ArgumentList.Add(a);
        }

        using var proc = Process.Start(psi)
            ?? throw new InvalidOperationException("Failed to start ffmpeg process.");
        await proc.WaitForExitAsync(ct);
        return proc.ExitCode;
    }
}

public static class ManagedEdlExporter
{
    private static string FormatTimecode(double seconds, int fps)
    {
        var safeFps = Math.Max(1, fps);
        var frames = Math.Max(0, (long)Math.Round(seconds * safeFps));
        var ff = frames % safeFps;
        var totalSecs = frames / safeFps;
        var ss = totalSecs % 60;
        var totalMins = totalSecs / 60;
        var mm = totalMins % 60;
        var hh = totalMins / 60;
        return $"{hh:00}:{mm:00}:{ss:00}:{ff:00}";
    }

    public static string BuildCmx3600Edl(TdoProjectDocument doc, int fps = 30)
    {
        var sb = new System.Text.StringBuilder();
        var cleanTitle = string.IsNullOrWhiteSpace(doc.Name) ? "TDO CUT" : doc.Name.Trim().ToUpperInvariant();
        sb.AppendLine($"TITLE: {cleanTitle}");
        sb.AppendLine("FCM: NON-DROP FRAME");
        sb.AppendLine();

        var ordered = doc.Clips
            .Where(c => c.TrackIndex == 0)
            .OrderBy(c => c.StartTime)
            .ToList();

        for (var i = 0; i < ordered.Count; i++)
        {
            var c = ordered[i];
            var rawReel = new string(c.Name.Where(ch => char.IsLetterOrDigit(ch) || ch == '_').Take(8).ToArray());
            var reel = (string.IsNullOrEmpty(rawReel) ? "AX" : rawReel).PadRight(8, ' ');
            var srcIn = FormatTimecode(c.SourceIn, fps);
            var srcOut = FormatTimecode(c.SourceIn + c.Duration * (c.Speed > 0 ? c.Speed : 1.0), fps);
            var recIn = FormatTimecode(c.StartTime, fps);
            var recOut = FormatTimecode(c.StartTime + c.Duration, fps);
            sb.AppendLine($"{i + 1:000}  {reel} B     C        {srcIn} {srcOut} {recIn} {recOut}");
            sb.AppendLine($"* FROM CLIP NAME: {c.Name}");
        }
        return sb.ToString();
    }
}
