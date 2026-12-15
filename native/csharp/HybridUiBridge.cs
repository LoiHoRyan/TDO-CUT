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

[StructLayout(LayoutKind.Sequential)]
public struct TdoMotifFrameMetrics
{
    public double Progress;
    public double EasedProgress;
    public double RemainingSec;
    public int Pct;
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
    public static extern double CoreEngine_ComputeStabilizeZoom(int stabilizeLevel);

    [DllImport(EngineLib, CallingConvention = CallingConvention.Cdecl)]
    public static extern double CoreEngine_EstimateFlickerDelta(
        byte[] frameA,
        byte[] frameB,
        int width,
        int height);

    [DllImport(EngineLib, CallingConvention = CallingConvention.Cdecl)]
    public static extern int CoreEngine_ApplyBiquadEq3Band(
        float[] pcm,
        int sampleCount,
        double sampleRate,
        double lowDb,
        double midDb,
        double highDb);

    [DllImport(EngineLib, CallingConvention = CallingConvention.Cdecl)]
    public static extern nint CoreEngine_CloneBuffer(byte[] src, int byteLen);

    [DllImport(EngineLib, CallingConvention = CallingConvention.Cdecl)]
    public static extern void CoreEngine_FreeBuffer(nint ptr);

    [DllImport(EngineLib, CallingConvention = CallingConvention.Cdecl)]
    public static extern TdoMotifFrameMetrics CoreEngine_ComputeMotifMetrics(double localTimeSec, double durationSec);

    [DllImport(EngineLib, CallingConvention = CallingConvention.Cdecl)]
    public static extern double CoreEngine_ComputeLufsGainScalar(double measuredLufs, double targetLufs);

    [DllImport(EngineLib, CallingConvention = CallingConvention.Cdecl)]
    public static extern double CoreEngine_AlignSfxStartToImpact(double impactTimeSec, double peakOffsetSec);

    [DllImport(EngineLib, CallingConvention = CallingConvention.Cdecl, CharSet = CharSet.Ansi)]
    public static extern ulong CoreEngine_ComputeClipHash64(
        string clipId,
        int trackIndex,
        double startTime,
        double duration,
        double speed,
        double volume);
}

public sealed class TdoMotifConfig
{
    [JsonPropertyName("presetId")]
    public string PresetId { get; set; } = "lower_third";

    [JsonPropertyName("title")]
    public string Title { get; set; } = string.Empty;

    [JsonPropertyName("subtitle")]
    public string? Subtitle { get; set; }

    [JsonPropertyName("accentColor")]
    public string AccentColor { get; set; } = "#00CAE0";
}

public sealed class TdoTackRecord
{
    [JsonPropertyName("id")]
    public string Id { get; set; } = string.Empty;

    [JsonPropertyName("startTime")]
    public double StartTime { get; set; }

    [JsonPropertyName("title")]
    public string Title { get; set; } = string.Empty;

    [JsonPropertyName("comment")]
    public string Comment { get; set; } = string.Empty;

    [JsonPropertyName("status")]
    public string Status { get; set; } = "pending";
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

    [JsonPropertyName("eqLowDb")]
    public double EqLowDb { get; set; } = 0.0;

    [JsonPropertyName("eqMidDb")]
    public double EqMidDb { get; set; } = 0.0;

    [JsonPropertyName("eqHighDb")]
    public double EqHighDb { get; set; } = 0.0;

    [JsonPropertyName("stabilizeLevel")]
    public string? StabilizeLevel { get; set; }

    [JsonPropertyName("subtitleText")]
    public string? SubtitleText { get; set; }

    [JsonPropertyName("motifConfig")]
    public TdoMotifConfig? MotifConfig { get; set; }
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

    [JsonPropertyName("tacks")]
    public List<TdoTackRecord> Tacks { get; set; } = new();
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
        var af = BuildEqAudioFilter(clip);

        var args = new List<string>
        {
            "-y",
            "-ss", ss,
            "-i", clip.FilePath,
            "-vf", vf,
            "-t", t,
        };
        if (!string.IsNullOrEmpty(af))
        {
            args.Add("-af");
            args.Add(af);
        }
        args.AddRange(new[]
        {
            "-c:v", "libx264",
            "-preset", "medium",
            "-crf", "18",
            "-vsync", "cfr",
            "-pix_fmt", "yuv420p",
            "-movflags", "+faststart",
            "-c:a", "aac",
            "-b:a", "192k",
            outputPath
        });
        return args;
    }

    public static IReadOnlyList<string> BuildProbeArgs(string inputPath)
    {
        return new[]
        {
            "-v", "error",
            "-show_format",
            "-show_streams",
            "-of", "json",
            inputPath
        };
    }

    public static IReadOnlyList<string> BuildVerifyOutputArgs(string outputPath)
    {
        return new[]
        {
            "-v", "error",
            "-select_streams", "v:0",
            "-show_entries", "stream=codec_name,width,height,r_frame_rate,bit_rate",
            "-of", "json",
            outputPath
        };
    }

    public static string? BuildEqAudioFilter(TdoClipRecord clip)
    {
        var filters = new List<string>();
        var low = Math.Clamp(clip.EqLowDb, -12.0, 12.0);
        var mid = Math.Clamp(clip.EqMidDb, -12.0, 12.0);
        var high = Math.Clamp(clip.EqHighDb, -12.0, 12.0);
        var inv = System.Globalization.CultureInfo.InvariantCulture;
        if (Math.Abs(low) >= 0.25) filters.Add($"equalizer=f=120:width_type=q:width=0.7:g={low.ToString("0.0", inv)}");
        if (Math.Abs(mid) >= 0.25) filters.Add($"equalizer=f=1000:width_type=q:width=1.0:g={mid.ToString("0.0", inv)}");
        if (Math.Abs(high) >= 0.25) filters.Add($"equalizer=f=6000:width_type=q:width=0.7:g={high.ToString("0.0", inv)}");
        return filters.Count > 0 ? string.Join(",", filters) : null;
    }

    public static double ComputeStabilizeZoomFactor(string? stabilizeLevel)
    {
        return stabilizeLevel switch
        {
            "minimum_cut" => 1.03,
            "recommended" => 1.06,
            "most_stable" => 1.12,
            _ => 1.0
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

    public static string BuildYouTubeChapters(TdoProjectDocument doc)
    {
        var sb = new System.Text.StringBuilder();
        var track0 = doc.Clips
            .Where(c => c.TrackIndex == 0)
            .OrderBy(c => c.StartTime)
            .ToList();
        if (track0.Count == 0)
        {
            return "00:00 Intro\n";
        }
        foreach (var clip in track0)
        {
            var secs = Math.Max(0, (int)Math.Floor(clip.StartTime));
            var hh = secs / 3600;
            var mm = (secs % 3600) / 60;
            var ss = secs % 60;
            var ts = hh > 0 ? $"{hh}:{mm:00}:{ss:00}" : $"{mm:00}:{ss:00}";
            var rawTitle = Path.GetFileNameWithoutExtension(clip.Name);
            var cleanTitle = string.IsNullOrWhiteSpace(rawTitle) ? clip.Id : rawTitle;
            sb.AppendLine($"{ts} {cleanTitle}");
        }
        return sb.ToString();
    }
}

public sealed record CSharpTimelineDiffEntry(string Kind, string ClipId, string Summary);

public sealed record CSharpTimelineDiffSummary(
    bool HasChanges,
    int AddedCount,
    int RemovedCount,
    int ModifiedCount,
    IReadOnlyList<CSharpTimelineDiffEntry> Entries
);

public static class TimelineDiffCalculator
{
    public static CSharpTimelineDiffSummary ComputeDiff(
        IReadOnlyList<TdoClipRecord> before,
        IReadOnlyList<TdoClipRecord> after)
    {
        var beforeMap = before.ToDictionary(c => c.Id, StringComparer.Ordinal);
        var afterMap = after.ToDictionary(c => c.Id, StringComparer.Ordinal);
        var entries = new List<CSharpTimelineDiffEntry>();
        int added = 0, removed = 0, modified = 0;

        foreach (var cur in after)
        {
            if (!beforeMap.TryGetValue(cur.Id, out var prev))
            {
                added++;
                entries.Add(new CSharpTimelineDiffEntry("added", cur.Id, $"+ {cur.Name} @ {cur.StartTime:0.0}s"));
                continue;
            }
            if (Math.Abs(prev.StartTime - cur.StartTime) > 1e-4 ||
                Math.Abs(prev.Duration - cur.Duration) > 1e-4 ||
                prev.TrackIndex != cur.TrackIndex ||
                !string.Equals(prev.SubtitleText ?? "", cur.SubtitleText ?? "", StringComparison.Ordinal))
            {
                modified++;
                entries.Add(new CSharpTimelineDiffEntry("modified", cur.Id, $"~ {cur.Name} ({prev.Duration:0.0}s -> {cur.Duration:0.0}s)"));
            }
        }
        foreach (var prev in before)
        {
            if (!afterMap.ContainsKey(prev.Id))
            {
                removed++;
                entries.Add(new CSharpTimelineDiffEntry("removed", prev.Id, $"- {prev.Name}"));
            }
        }
        return new CSharpTimelineDiffSummary(entries.Count > 0, added, removed, modified, entries);
    }
}

public static class CaptionClauseBalancer
{
    public static IReadOnlyList<string> SplitIntoBalancedClauses(string text, int maxWords = 7, int minWords = 3)
    {
        if (string.IsNullOrWhiteSpace(text)) return Array.Empty<string>();
        var words = text.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries);
        if (words.Length <= maxWords) return new[] { string.Join(' ', words) };

        var phrases = new List<List<string>>();
        var buf = new List<string>();
        for (var i = 0; i < words.Length; i++)
        {
            var w = words[i];
            buf.Add(w);
            var remaining = words.Length - 1 - i;
            var hasPunct = w.EndsWith(',') || w.EndsWith('.') || w.EndsWith('!') || w.EndsWith('?') || w.EndsWith(';');
            if ((buf.Count >= maxWords && remaining >= minWords) || (buf.Count >= minWords && remaining >= minWords && hasPunct))
            {
                phrases.Add(buf);
                buf = new List<string>();
            }
        }
        if (buf.Count > 0)
        {
            if (phrases.Count > 0 && buf.Count < 3 && phrases[^1].Count + buf.Count <= maxWords + 2)
            {
                phrases[^1].AddRange(buf);
            }
            else
            {
                phrases.Add(buf);
            }
        }
        return phrases.Select(p => string.Join(' ', p)).ToList();
    }
}
