using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using System.Xml.Linq;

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

[StructLayout(LayoutKind.Sequential)]
public struct TdoVideoScopeSummary
{
    public int Valid;
    public int PixelCount;
    public double MeanLuma;
    public double MeanR;
    public double MeanG;
    public double MeanB;
    public double P5Luma;
    public double P50Luma;
    public double P95Luma;
    public double ClippedWhitePct;
    public double CrushedBlackPct;
    public double BroadcastLegalPct;
}

public static class NativeCppCoreInterop
{
    private const string EngineLib = "tdocut_core_engine";

    [DllImport(EngineLib, CallingConvention = CallingConvention.Cdecl)]
    public static extern int CoreEngine_InitGpuContext(int width, int height, double fps);

    [DllImport(EngineLib, CallingConvention = CallingConvention.Cdecl)]
    public static extern void CoreEngine_SeekPlayhead(double timeSeconds);

    [DllImport(EngineLib, CallingConvention = CallingConvention.Cdecl)]
    public static extern int CoreEngine_UpdateClipCrop([MarshalAs(UnmanagedType.LPUTF8Str)] string clipId, TdoCropPayload crop);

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

    [DllImport(EngineLib, CallingConvention = CallingConvention.Cdecl)]
    public static extern TdoCubeLutSummary CoreEngine_ParseCubeLut([MarshalAs(UnmanagedType.LPUTF8Str)] string cubeText);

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
        int channels,
        double sampleRate,
        double lowDb,
        double midDb,
        double highDb);

    [DllImport(EngineLib, CallingConvention = CallingConvention.Cdecl)]
    public static extern int CoreEngine_ApplyDeterministicGrain(
        byte[] rgba,
        int width,
        int height,
        double amount0To100,
        int frameSeed);

    [DllImport(EngineLib, CallingConvention = CallingConvention.Cdecl)]
    public static extern int CoreEngine_ApplyAlphaEdgeFeather(
        byte[] rgba,
        int width,
        int height,
        double softLow,
        double softHigh);

    [DllImport(EngineLib, CallingConvention = CallingConvention.Cdecl)]
    public static extern int CoreEngine_ApplyColorGradeRgba(
        byte[] rgba,
        int width,
        int height,
        double brightness,
        double contrast,
        double saturation,
        double warmth,
        double exposure);

    [DllImport(EngineLib, CallingConvention = CallingConvention.Cdecl)]
    public static extern int CoreEngine_ApplyBoxBlurRgba(
        byte[] rgba,
        int width,
        int height,
        int radius);

    [DllImport(EngineLib, CallingConvention = CallingConvention.Cdecl)]
    public static extern int CoreEngine_ApplySharpenRgba(
        byte[] rgba,
        int width,
        int height,
        double amount);

    [DllImport(EngineLib, CallingConvention = CallingConvention.Cdecl)]
    public static extern int CoreEngine_UnblackenRgba(
        byte[] rgba,
        int width,
        int height,
        double lumaThreshold,
        double radialFeather);

    [DllImport(EngineLib, CallingConvention = CallingConvention.Cdecl)]
    public static extern int CoreEngine_CompositeScreenRgba(
        byte[] dstRgba,
        byte[] srcRgba,
        int width,
        int height,
        double opacity);

    [DllImport(EngineLib, CallingConvention = CallingConvention.Cdecl)]
    public static extern int CoreEngine_ApplyFullCubeLutRgba(
        byte[] rgba,
        int width,
        int height,
        [MarshalAs(UnmanagedType.LPUTF8Str)] string cubeText,
        double intensity);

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

    [DllImport(EngineLib, CallingConvention = CallingConvention.Cdecl)]
    public static extern ulong CoreEngine_ComputeClipHash64(
        [MarshalAs(UnmanagedType.LPUTF8Str)] string clipId,
        int trackIndex,
        double startTime,
        double duration,
        double speed,
        double volume);

    [DllImport(EngineLib, CallingConvention = CallingConvention.Cdecl)]
    public static extern TdoVideoScopeSummary CoreEngine_AnalyzeRgbaScopes(
        byte[] rgba,
        int width,
        int height,
        uint[]? outLumaHist256);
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
    public double Volume { get; set; } = 100.0;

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

        if (doc.Clips is null)
        {
            errors.Add("Clips collection must not be null.");
            return (doc, new ProjectValidationResult(false, errors, 0, 0));
        }

        foreach (var clip in doc.Clips)
        {
            if (clip is null)
            {
                errors.Add("Clip entry must not be null.");
                continue;
            }
            if (string.IsNullOrWhiteSpace(clip.Id) || !seenIds.Add(clip.Id))
            {
                errors.Add($"Duplicate or missing clip id: '{clip.Id}'.");
            }
            if (!double.IsFinite(clip.StartTime) || clip.StartTime < 0)
            {
                errors.Add($"Clip '{clip.Id}' has invalid startTime ({clip.StartTime}).");
            }
            if (!double.IsFinite(clip.Duration) || clip.Duration <= 0)
            {
                errors.Add($"Clip '{clip.Id}' must have positive finite duration ({clip.Duration}).");
            }
            if (!double.IsFinite(clip.Speed) || clip.Speed < 0.25 || clip.Speed > 4.0)
            {
                errors.Add($"Clip '{clip.Id}' speed {clip.Speed}x is out of valid range [0.25 .. 4.0].");
            }
            if (clip.TrackIndex == 0) track0Count++;
            if (double.IsFinite(clip.StartTime) && double.IsFinite(clip.Duration))
            {
                totalDur = Math.Max(totalDur, clip.StartTime + Math.Max(0, clip.Duration));
            }
        }

        return (doc, new ProjectValidationResult(errors.Count == 0, errors, Math.Round(totalDur, 3), track0Count));
    }
}

public static class FfmpegBatchLauncher
{
    private static readonly Regex FfmpegTimeRegex = new(
        @"time=(\d{1,3}):(\d{2}):(\d{2}(?:\.\d+)?)",
        RegexOptions.Compiled | RegexOptions.CultureInvariant);

    public static IReadOnlyList<string> BuildRenderArgs(
        TdoClipRecord clip,
        string outputPath,
        int width = 1920,
        int height = 1080,
        int fps = 30,
        string? vidstabTransformPath = null)
    {
        var inv = CultureInfo.InvariantCulture;
        var safeSpeed = NormalizeSpeed(clip.Speed);
        var invSpeed = (1.0 / safeSpeed).ToString("0.####", inv);
        var ss = Math.Max(0, clip.SourceIn).ToString("0.###", inv);
        var t = Math.Max(0.2, clip.Duration).ToString("0.###", inv);

        var vfParts = new List<string>
        {
            $"setpts={invSpeed}*PTS"
        };
        var stabilizeFilter = BuildStabilizeVideoFilter(clip.StabilizeLevel, vidstabTransformPath);
        if (!string.IsNullOrEmpty(stabilizeFilter))
        {
            vfParts.Add(stabilizeFilter);
        }
        vfParts.Add($"fps={fps}");
        vfParts.Add($"scale={width}:{height}:force_original_aspect_ratio=decrease");
        vfParts.Add($"pad={width}:{height}:(ow-iw)/2:(oh-ih)/2:black");
        var vf = string.Join(",", vfParts);

        var af = BuildAudioFilterChain(clip);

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
            "-fps_mode", "cfr",
            "-pix_fmt", "yuv420p",
            "-movflags", "+faststart",
            "-c:a", "aac",
            "-b:a", "192k",
            "-ac", "2",
            "-ar", "48000",
            outputPath
        });
        return args;
    }

    public static double NormalizeSpeed(double speed)
    {
        if (!double.IsFinite(speed) || speed <= 0.0)
        {
            return 1.0;
        }
        return Math.Clamp(speed, 0.25, 4.0);
    }

    public static IReadOnlyList<string> BuildAtempoFilters(double speed)
    {
        var safeSpeed = NormalizeSpeed(speed);
        if (Math.Abs(safeSpeed - 1.0) <= 1e-3)
        {
            return Array.Empty<string>();
        }

        var inv = CultureInfo.InvariantCulture;
        var stages = new List<string>();
        var remaining = safeSpeed;

        while (remaining > 2.0 + 1e-6)
        {
            stages.Add("atempo=2.0");
            remaining /= 2.0;
        }
        while (remaining < 0.5 - 1e-6)
        {
            stages.Add("atempo=0.5");
            remaining /= 0.5;
        }
        if (Math.Abs(remaining - 1.0) > 1e-3 || stages.Count == 0)
        {
            stages.Add($"atempo={remaining.ToString("0.0###", inv)}");
        }
        return stages;
    }

    public static string? BuildStabilizeVideoFilter(string? stabilizeLevel, string? vidstabTransformPath = null)
    {
        var zoom = ComputeStabilizeZoomFactor(stabilizeLevel);
        if (zoom <= 1.001)
        {
            return null;
        }

        var inv = CultureInfo.InvariantCulture;
        if (!string.IsNullOrWhiteSpace(vidstabTransformPath))
        {
            var smoothing = stabilizeLevel switch
            {
                "minimum_cut" => 8,
                "recommended" => 15,
                "most_stable" => 25,
                _ => 10
            };
            var zoomPct = ((zoom - 1.0) * 100.0).ToString("0.##", inv);
            if (vidstabTransformPath.IndexOfAny(new[] { '\0', '\r', '\n' }) >= 0)
            {
                throw new ArgumentException("Transform path contains control characters.", nameof(vidstabTransformPath));
            }
            var escapedPath = vidstabTransformPath
                .Replace('\\', '/')
                .Replace("\\", "\\\\")
                .Replace(":", "\\:")
                .Replace("'", "'\\''");
            return $"vidstabtransform=input='{escapedPath}':smoothing={smoothing}:zoom={zoomPct}:optzoom=1";
        }

        var zoomStr = zoom.ToString("0.##", inv);
        return $"crop=iw/{zoomStr}:ih/{zoomStr}:(iw-ow)/2:(ih-oh)/2";
    }

    public static string? BuildAudioFilterChain(TdoClipRecord clip)
    {
        var filters = new List<string>();
        filters.AddRange(BuildAtempoFilters(clip.Speed));

        var vol = Math.Clamp(clip.Volume, 0, 200) / 100.0;
        if (Math.Abs(vol - 1.0) >= 0.005)
        {
            filters.Add($"volume={vol.ToString("0.###", CultureInfo.InvariantCulture)}");
        }

        var eqFilter = BuildEqAudioFilter(clip);
        if (!string.IsNullOrEmpty(eqFilter))
        {
            filters.Add(eqFilter);
        }

        return filters.Count > 0 ? string.Join(",", filters) : null;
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
        var inv = CultureInfo.InvariantCulture;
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

    public static string BuildVfxCompositeFiltergraph(
        string? blendMode,
        double opacity = 1.0,
        int width = 1920,
        int height = 1080)
    {
        var inv = CultureInfo.InvariantCulture;
        var safeW = Math.Max(64, width);
        var safeH = Math.Max(64, height);
        var safeOpacity = Math.Clamp(double.IsFinite(opacity) ? opacity : 1.0, 0.0, 1.0);
        var mode = (blendMode ?? "screen").Trim().ToLowerInvariant() switch
        {
            "lighter" or "add" => "addition",
            "normal" => "normal",
            _ => "screen"
        };
        if (mode == "normal")
        {
            return $"[1:v]scale={safeW}:{safeH}:force_original_aspect_ratio=decrease,format=rgba,colorchannelmixer=aa={safeOpacity.ToString("0.###", inv)}[vfx];[0:v][vfx]overlay=(W-w)/2:(H-h)/2:shortest=1[vout]";
        }
        return $"[1:v]scale={safeW}:{safeH}:force_original_aspect_ratio=decrease,pad={safeW}:{safeH}:(ow-iw)/2:(oh-ih)/2:black,format=rgba[vfx];[0:v][vfx]blend=all_mode={mode}:all_opacity={safeOpacity.ToString("0.###", inv)}:shortest=1[vout]";
    }

    public static bool TryParseFfmpegTimeSeconds(string? line, out double seconds)
    {
        seconds = 0.0;
        if (string.IsNullOrWhiteSpace(line))
        {
            return false;
        }
        var match = FfmpegTimeRegex.Match(line);
        if (!match.Success)
        {
            return false;
        }
        if (!int.TryParse(match.Groups[1].Value, NumberStyles.Integer, CultureInfo.InvariantCulture, out var hh) ||
            !int.TryParse(match.Groups[2].Value, NumberStyles.Integer, CultureInfo.InvariantCulture, out var mm) ||
            !double.TryParse(match.Groups[3].Value, NumberStyles.Float, CultureInfo.InvariantCulture, out var ss))
        {
            return false;
        }
        seconds = hh * 3600.0 + mm * 60.0 + ss;
        return double.IsFinite(seconds);
    }

    public static async Task DrainStderrWithProgressAsync(
        StreamReader stderrReader,
        Action<double>? onProgressSeconds,
        CancellationToken ct = default)
    {
        while (true)
        {
            var line = await stderrReader.ReadLineAsync(ct).ConfigureAwait(false);
            if (line is null)
            {
                break;
            }
            if (onProgressSeconds is not null && TryParseFfmpegTimeSeconds(line, out var secs))
            {
                onProgressSeconds(secs);
            }
        }
    }

    public static async Task<int> ExecuteFfmpegAsync(
        IReadOnlyList<string> args,
        CancellationToken ct = default,
        Action<double>? onProgressSeconds = null)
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

        try
        {
            // Drain stdout and stderr concurrently before WaitForExitAsync to avoid pipe buffer deadlocks.
            Task<string> stdoutTask = proc.StandardOutput.ReadToEndAsync(ct);
            Task stderrTask = onProgressSeconds is null
                ? proc.StandardError.ReadToEndAsync(ct)
                : DrainStderrWithProgressAsync(proc.StandardError, onProgressSeconds, ct);

            await Task.WhenAll(stdoutTask, stderrTask).ConfigureAwait(false);
            await proc.WaitForExitAsync(ct).ConfigureAwait(false);
            return proc.ExitCode;
        }
        catch (OperationCanceledException)
        {
            try
            {
                if (!proc.HasExited)
                {
                    proc.Kill(entireProcessTree: true);
                }
            }
            catch
            {
                // Ignore cleanup error when process is already exiting.
            }
            throw;
        }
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
            var safeName = c.Name ?? string.Empty;
            var rawReel = new string(safeName.Where(ch => char.IsLetterOrDigit(ch) || ch == '_').Take(8).ToArray());
            var reel = (string.IsNullOrEmpty(rawReel) ? "AX" : rawReel).PadRight(8, ' ');
            var safeSpeed = FfmpegBatchLauncher.NormalizeSpeed(c.Speed);
            var srcIn = FormatTimecode(c.SourceIn, fps);
            var srcOut = FormatTimecode(c.SourceIn + c.Duration * safeSpeed, fps);
            var recIn = FormatTimecode(c.StartTime, fps);
            var recOut = FormatTimecode(c.StartTime + c.Duration, fps);
            sb.AppendLine($"{i + 1:000}  {reel} B     C        {srcIn} {srcOut} {recIn} {recOut}");
            sb.AppendLine($"* FROM CLIP NAME: {safeName}");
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

    public static (int Width, int Height) ResolveDimensions(string? aspectRatio)
    {
        return aspectRatio switch
        {
            "9:16" => (1080, 1920),
            "1:1" => (1080, 1080),
            "4:3" => (1440, 1080),
            "3:4" => (1080, 1440),
            _ => (1920, 1080)
        };
    }

    private static string FormatFcpxmlTime(double seconds, int fps)
    {
        var safeFps = Math.Max(1, fps);
        var frames = Math.Max(0, (long)Math.Round(seconds * safeFps));
        if (frames == 0)
        {
            return "0s";
        }
        return frames % safeFps == 0
            ? $"{frames / safeFps}s"
            : $"{frames * 100}/{safeFps * 100}s";
    }

    private static string ResolveFileUri(string? filePath)
    {
        if (string.IsNullOrWhiteSpace(filePath))
        {
            return "file:///untitled.mp4";
        }
        if (Uri.TryCreate(filePath, UriKind.Absolute, out var uri))
        {
            return uri.AbsoluteUri;
        }
        var normalized = filePath.Replace('\\', '/').TrimStart('/');
        var encoded = string.Join('/', normalized.Split('/').Select(Uri.EscapeDataString));
        return $"file:///{encoded}";
    }

    public static string BuildFcpxml(TdoProjectDocument doc, int fps = 30)
    {
        var safeFps = Math.Max(1, fps);
        var (width, height) = ResolveDimensions(doc.AspectRatio);
        var projectTitle = string.IsNullOrWhiteSpace(doc.Name) ? "TDO CUT Export" : doc.Name.Trim();

        var resources = new XElement("resources",
            new XElement("format",
                new XAttribute("id", "r1"),
                new XAttribute("name", $"FFVideoFormat{height}p{safeFps}"),
                new XAttribute("frameDuration", $"100/{safeFps * 100}s"),
                new XAttribute("width", width),
                new XAttribute("height", height)));

        var mediaClips = doc.Clips
            .Where(c => c.TrackIndex == 0 || c.TrackIndex == 1)
            .OrderBy(c => c.TrackIndex)
            .ThenBy(c => c.StartTime)
            .ToList();

        var assetIdByClipKey = new Dictionary<string, string>(StringComparer.Ordinal);
        for (var i = 0; i < mediaClips.Count; i++)
        {
            var clip = mediaClips[i];
            var resId = $"r{i + 2}";
            assetIdByClipKey[$"{clip.TrackIndex}:{clip.Id}"] = resId;
            var speed = FfmpegBatchLauncher.NormalizeSpeed(clip.Speed);
            var sourceSpan = Math.Max(0.1, clip.SourceIn + clip.Duration * speed);
            var assetEl = new XElement("asset",
                new XAttribute("id", resId),
                new XAttribute("name", string.IsNullOrWhiteSpace(clip.Name) ? clip.Id : clip.Name),
                new XAttribute("start", "0s"),
                new XAttribute("duration", FormatFcpxmlTime(sourceSpan, safeFps)),
                new XAttribute("hasVideo", clip.TrackIndex == 0 ? "1" : "0"),
                new XAttribute("hasAudio", "1"),
                new XAttribute("format", "r1"),
                new XElement("media-rep",
                    new XAttribute("kind", "original-media"),
                    new XAttribute("src", ResolveFileUri(clip.FilePath))));
            resources.Add(assetEl);
        }

        var track0 = doc.Clips.Where(c => c.TrackIndex == 0).OrderBy(c => c.StartTime).ToList();
        var track1 = doc.Clips.Where(c => c.TrackIndex == 1).OrderBy(c => c.StartTime).ToList();
        var track2 = doc.Clips.Where(c => c.TrackIndex == 2 && !string.IsNullOrWhiteSpace(c.SubtitleText)).OrderBy(c => c.StartTime).ToList();

        var spine = new XElement("spine");
        var spineAnchors = new List<(double Start, double End, XElement Element, double SourceIn)>();
        double cursor = 0.0;
        foreach (var clip in track0)
        {
            if (clip.StartTime > cursor + 0.001)
            {
                var gapDur = clip.StartTime - cursor;
                var gapEl = new XElement("gap",
                    new XAttribute("name", "Gap"),
                    new XAttribute("offset", FormatFcpxmlTime(cursor, safeFps)),
                    new XAttribute("duration", FormatFcpxmlTime(gapDur, safeFps)));
                spine.Add(gapEl);
                spineAnchors.Add((cursor, cursor + gapDur, gapEl, 0.0));
                cursor += gapDur;
            }

            var speed = FfmpegBatchLauncher.NormalizeSpeed(clip.Speed);
            var assetClip = new XElement("asset-clip",
                new XAttribute("ref", assetIdByClipKey[$"{clip.TrackIndex}:{clip.Id}"]),
                new XAttribute("offset", FormatFcpxmlTime(cursor, safeFps)),
                new XAttribute("name", string.IsNullOrWhiteSpace(clip.Name) ? clip.Id : clip.Name),
                new XAttribute("start", FormatFcpxmlTime(clip.SourceIn, safeFps)),
                new XAttribute("duration", FormatFcpxmlTime(clip.Duration, safeFps)),
                new XAttribute("tcFormat", "NDF"));

            if (Math.Abs(speed - 1.0) > 1e-3)
            {
                var srcOut = clip.SourceIn + clip.Duration * speed;
                assetClip.Add(new XElement("timeMap",
                    new XElement("timept",
                        new XAttribute("time", "0s"),
                        new XAttribute("value", FormatFcpxmlTime(clip.SourceIn, safeFps)),
                        new XAttribute("interp", "linear")),
                    new XElement("timept",
                        new XAttribute("time", FormatFcpxmlTime(clip.Duration, safeFps)),
                        new XAttribute("value", FormatFcpxmlTime(srcOut, safeFps)),
                        new XAttribute("interp", "linear"))));
            }

            spine.Add(assetClip);
            spineAnchors.Add((cursor, cursor + clip.Duration, assetClip, clip.SourceIn));
            cursor += clip.Duration;
        }

        if (track2.Count > 0)
        {
            resources.Add(new XElement("effect",
                new XAttribute("id", "e1"),
                new XAttribute("name", "Basic Title"),
                new XAttribute("uid", ".../Titles.localized/Bumper:Opener.localized/Basic Title.localized/Basic Title.moti")));
        }

        if (track1.Count > 0 || track2.Count > 0)
        {
            if (spineAnchors.Count == 0)
            {
                var maxEnd = doc.Clips.Select(c => c.StartTime + c.Duration).DefaultIfEmpty(1.0).Max();
                var rootGap = new XElement("gap",
                    new XAttribute("name", "Timeline"),
                    new XAttribute("offset", "0s"),
                    new XAttribute("duration", FormatFcpxmlTime(maxEnd, safeFps)));
                spine.Add(rootGap);
                spineAnchors.Add((0.0, maxEnd, rootGap, 0.0));
            }

            (double AnchorStart, XElement AnchorEl, double AnchorSourceIn) ResolveAnchor(double clipStart)
            {
                foreach (var node in spineAnchors)
                {
                    if (clipStart >= node.Start - 1e-3 && clipStart < node.End + 1e-3)
                    {
                        return (node.Start, node.Element, node.SourceIn);
                    }
                }
                var last = spineAnchors[^1];
                return (last.Start, last.Element, last.SourceIn);
            }

            foreach (var audioClip in track1)
            {
                var (anchorStart, anchorEl, anchorSourceIn) = ResolveAnchor(audioClip.StartTime);
                var relOffset = Math.Max(0.0, audioClip.StartTime - anchorStart) + anchorSourceIn;
                anchorEl.Add(new XElement("asset-clip",
                    new XAttribute("ref", assetIdByClipKey[$"{audioClip.TrackIndex}:{audioClip.Id}"]),
                    new XAttribute("lane", "-1"),
                    new XAttribute("offset", FormatFcpxmlTime(relOffset, safeFps)),
                    new XAttribute("name", string.IsNullOrWhiteSpace(audioClip.Name) ? audioClip.Id : audioClip.Name),
                    new XAttribute("start", FormatFcpxmlTime(audioClip.SourceIn, safeFps)),
                    new XAttribute("duration", FormatFcpxmlTime(audioClip.Duration, safeFps)),
                    new XAttribute("role", "music")));
            }

            foreach (var subClip in track2)
            {
                var (anchorStart, anchorEl, anchorSourceIn) = ResolveAnchor(subClip.StartTime);
                var relOffset = Math.Max(0.0, subClip.StartTime - anchorStart) + anchorSourceIn;
                var tsId = $"ts_{subClip.Id}";
                anchorEl.Add(new XElement("title",
                    new XAttribute("ref", "e1"),
                    new XAttribute("lane", "1"),
                    new XAttribute("offset", FormatFcpxmlTime(relOffset, safeFps)),
                    new XAttribute("name", string.IsNullOrWhiteSpace(subClip.Name) ? subClip.Id : subClip.Name),
                    new XAttribute("start", "0s"),
                    new XAttribute("duration", FormatFcpxmlTime(subClip.Duration, safeFps)),
                    new XElement("text",
                        new XElement("text-style",
                            new XAttribute("ref", tsId),
                            subClip.SubtitleText ?? string.Empty)),
                    new XElement("text-style-def",
                        new XAttribute("id", tsId),
                        new XElement("text-style",
                            new XAttribute("font", "Helvetica"),
                            new XAttribute("fontSize", "54"),
                            new XAttribute("fontColor", "1 1 1 1"),
                            new XAttribute("alignment", "center")))));
            }
        }

        var totalDuration = doc.Clips.Select(c => c.StartTime + c.Duration).DefaultIfEmpty(0.0).Max();
        var fcpxmlDoc = new XDocument(
            new XDeclaration("1.0", "UTF-8", null),
            new XElement("fcpxml",
                new XAttribute("version", "1.10"),
                resources,
                new XElement("library",
                    new XElement("event",
                        new XAttribute("name", "TDO CUT Export"),
                        new XElement("project",
                            new XAttribute("name", projectTitle),
                            new XElement("sequence",
                                new XAttribute("format", "r1"),
                                new XAttribute("duration", FormatFcpxmlTime(totalDuration, safeFps)),
                                new XAttribute("tcStart", "0s"),
                                new XAttribute("tcFormat", "NDF"),
                                new XAttribute("audioLayout", "stereo"),
                                new XAttribute("audioRate", "48k"),
                                spine))))));

        using var writer = new Utf8StringWriter(CultureInfo.InvariantCulture);
        fcpxmlDoc.Save(writer, SaveOptions.None);
        return writer.ToString();
    }

    private sealed class Utf8StringWriter(IFormatProvider formatProvider) : StringWriter(formatProvider)
    {
        public override Encoding Encoding => Encoding.UTF8;
    }
}

public sealed record TdoHostProbeInfo(
    [property: JsonPropertyName("name")] string Name,
    [property: JsonPropertyName("runtime")] string Runtime,
    [property: JsonPropertyName("os")] string Os,
    [property: JsonPropertyName("architecture")] string Architecture,
    [property: JsonPropertyName("nativeLibraryLoaded")] bool NativeLibraryLoaded,
    [property: JsonPropertyName("nativeStatus")] string NativeStatus,
    [property: JsonPropertyName("ffmpegAvailable")] bool FfmpegAvailable,
    [property: JsonPropertyName("ffprobeAvailable")] bool FfprobeAvailable
);

public sealed record TdoClipDiagnostic(
    [property: JsonPropertyName("id")] string Id,
    [property: JsonPropertyName("name")] string Name,
    [property: JsonPropertyName("trackIndex")] int TrackIndex,
    [property: JsonPropertyName("startTime")] double StartTime,
    [property: JsonPropertyName("duration")] double Duration,
    [property: JsonPropertyName("speed")] double Speed,
    [property: JsonPropertyName("volume")] double Volume,
    [property: JsonPropertyName("stabilizeLevel")] string? StabilizeLevel,
    [property: JsonPropertyName("stabilizeZoomFactor")] double StabilizeZoomFactor,
    [property: JsonPropertyName("atempoStages")] IReadOnlyList<string> AtempoStages,
    [property: JsonPropertyName("audioFilter")] string? AudioFilter,
    [property: JsonPropertyName("sourceFileExists")] bool SourceFileExists
);

public sealed record TdoProjectDiagnostic(
    [property: JsonPropertyName("isValid")] bool IsValid,
    [property: JsonPropertyName("errors")] IReadOnlyList<string> Errors,
    [property: JsonPropertyName("id")] string Id,
    [property: JsonPropertyName("name")] string Name,
    [property: JsonPropertyName("aspectRatio")] string AspectRatio,
    [property: JsonPropertyName("width")] int Width,
    [property: JsonPropertyName("height")] int Height,
    [property: JsonPropertyName("totalDurationSec")] double TotalDurationSec,
    [property: JsonPropertyName("clipCount")] int ClipCount,
    [property: JsonPropertyName("track0Count")] int Track0Count,
    [property: JsonPropertyName("track1Count")] int Track1Count,
    [property: JsonPropertyName("track2Count")] int Track2Count,
    [property: JsonPropertyName("clips")] IReadOnlyList<TdoClipDiagnostic> Clips
);

public sealed record TdoDiagnosticReport(
    [property: JsonPropertyName("host")] TdoHostProbeInfo Host,
    [property: JsonPropertyName("project")] TdoProjectDiagnostic? Project
);

public static class HybridDiagnosticInspector
{
    private static readonly JsonSerializerOptions PrettyJsonOpts = new()
    {
        WriteIndented = true
    };

    private static bool CheckExecutableOnPath(string command)
    {
        try
        {
            var pathEnv = Environment.GetEnvironmentVariable("PATH") ?? string.Empty;
            var dirs = pathEnv.Split(Path.PathSeparator, StringSplitOptions.RemoveEmptyEntries);
            var isWin = OperatingSystem.IsWindows();
            var candidates = isWin
                ? new[] { $"{command}.exe", $"{command}.cmd", $"{command}.bat", command }
                : new[] { command };
            foreach (var dir in dirs)
            {
                foreach (var candidate in candidates)
                {
                    if (File.Exists(Path.Combine(dir, candidate)))
                    {
                        return true;
                    }
                }
            }
            return false;
        }
        catch
        {
            return false;
        }
    }

    public static TdoDiagnosticReport Inspect(string? projectJson = null, bool probeTools = true)
    {
        bool nativeLoaded = false;
        string nativeStatus = "skipped";
        if (probeTools)
        {
            try
            {
                nativeLoaded = NativeCppCoreInterop.CoreEngine_InitGpuContext(1920, 1080, 30.0) == 1;
                nativeStatus = nativeLoaded ? "initialized" : "init_returned_false";
            }
            catch (DllNotFoundException)
            {
                nativeStatus = "native_library_not_found";
            }
            catch (Exception ex)
            {
                nativeStatus = $"native_error: {ex.GetType().Name}";
            }
        }

        var host = new TdoHostProbeInfo(
            Name: "TdoCutHost",
            Runtime: RuntimeInformation.FrameworkDescription,
            Os: RuntimeInformation.OSDescription,
            Architecture: RuntimeInformation.ProcessArchitecture.ToString(),
            NativeLibraryLoaded: nativeLoaded,
            NativeStatus: nativeStatus,
            FfmpegAvailable: probeTools && CheckExecutableOnPath("ffmpeg"),
            FfprobeAvailable: probeTools && CheckExecutableOnPath("ffprobe")
        );

        TdoProjectDiagnostic? projectDiag = null;
        if (projectJson is not null)
        {
            var (doc, validation) = HybridProjectValidator.ValidateJson(projectJson);
            var (w, h) = ManagedEdlExporter.ResolveDimensions(doc?.AspectRatio);
            var clipDiags = (doc?.Clips ?? new List<TdoClipRecord>())
                .Select(c => new TdoClipDiagnostic(
                    Id: c.Id,
                    Name: c.Name,
                    TrackIndex: c.TrackIndex,
                    StartTime: c.StartTime,
                    Duration: c.Duration,
                    Speed: FfmpegBatchLauncher.NormalizeSpeed(c.Speed),
                    Volume: c.Volume,
                    StabilizeLevel: c.StabilizeLevel,
                    StabilizeZoomFactor: FfmpegBatchLauncher.ComputeStabilizeZoomFactor(c.StabilizeLevel),
                    AtempoStages: FfmpegBatchLauncher.BuildAtempoFilters(c.Speed),
                    AudioFilter: FfmpegBatchLauncher.BuildAudioFilterChain(c),
                    SourceFileExists: !string.IsNullOrWhiteSpace(c.FilePath) && File.Exists(c.FilePath)))
                .ToList();

            projectDiag = new TdoProjectDiagnostic(
                IsValid: validation.IsValid,
                Errors: validation.Errors,
                Id: doc?.Id ?? string.Empty,
                Name: doc?.Name ?? string.Empty,
                AspectRatio: doc?.AspectRatio ?? "16:9",
                Width: w,
                Height: h,
                TotalDurationSec: validation.TotalDurationSec,
                ClipCount: clipDiags.Count,
                Track0Count: clipDiags.Count(c => c.TrackIndex == 0),
                Track1Count: clipDiags.Count(c => c.TrackIndex == 1),
                Track2Count: clipDiags.Count(c => c.TrackIndex == 2),
                Clips: clipDiags
            );
        }

        return new TdoDiagnosticReport(host, projectDiag);
    }

    public static string BuildInspectJson(string? projectJson = null, bool probeTools = true)
    {
        return JsonSerializer.Serialize(Inspect(projectJson, probeTools), PrettyJsonOpts);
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
        var beforeMap = new Dictionary<string, TdoClipRecord>(StringComparer.Ordinal);
        foreach (var c in before)
        {
            if (c is not null && !string.IsNullOrEmpty(c.Id))
            {
                beforeMap.TryAdd(c.Id, c);
            }
        }
        var afterMap = new Dictionary<string, TdoClipRecord>(StringComparer.Ordinal);
        foreach (var c in after)
        {
            if (c is not null && !string.IsNullOrEmpty(c.Id))
            {
                afterMap.TryAdd(c.Id, c);
            }
        }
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

public static class VideoScopeAnalyzer
{
    public static TdoVideoScopeSummary AnalyzeRgbaManaged(
        ReadOnlySpan<byte> rgba,
        int width,
        int height,
        uint[]? outLumaHist = null)
    {
        var summary = new TdoVideoScopeSummary();
        const long MaxScopePixels = 67_108_864L;
        if (width <= 0 || height <= 0) return summary;
        long total64 = (long)width * height;
        if (total64 <= 0 || total64 > MaxScopePixels || rgba.Length < total64 * 4) return summary;
        int total = (int)total64;

        var hist = new uint[256];
        long sumR = 0, sumG = 0, sumB = 0, sumY = 0;
        int clippedWhite = 0, crushedBlack = 0, legalCount = 0;

        for (int i = 0; i < total; i++)
        {
            int off = i * 4;
            byte r = rgba[off];
            byte g = rgba[off + 1];
            byte b = rgba[off + 2];
            int y = Math.Clamp((int)Math.Round(0.2126 * r + 0.7152 * g + 0.0722 * b), 0, 255);

            hist[y]++;
            sumR += r;
            sumG += g;
            sumB += b;
            sumY += y;

            if (r >= 250 || g >= 250 || b >= 250 || y >= 250) clippedWhite++;
            if (y <= 10) crushedBlack++;
            if (y >= 16 && y <= 235 && r >= 16 && r <= 235 && g >= 16 && g <= 235 && b >= 16 && b <= 235) legalCount++;
        }

        if (outLumaHist is not null && outLumaHist.Length >= 256)
        {
            Array.Copy(hist, outLumaHist, 256);
        }

        double Percentile(double pct)
        {
            double target = Math.Clamp(pct, 0.0, 1.0) * (total - 1);
            ulong cum = 0;
            for (int bin = 0; bin < 256; bin++)
            {
                cum += hist[bin];
                if (cum > target) return bin;
            }
            return 255.0;
        }

        double invPct = 100.0 / total;
        summary.Valid = 1;
        summary.PixelCount = total;
        summary.MeanR = sumR / (double)total;
        summary.MeanG = sumG / (double)total;
        summary.MeanB = sumB / (double)total;
        summary.MeanLuma = sumY / (double)total;
        summary.P5Luma = Percentile(0.05);
        summary.P50Luma = Percentile(0.50);
        summary.P95Luma = Percentile(0.95);
        summary.ClippedWhitePct = clippedWhite * invPct;
        summary.CrushedBlackPct = crushedBlack * invPct;
        summary.BroadcastLegalPct = legalCount * invPct;
        return summary;
    }
}
