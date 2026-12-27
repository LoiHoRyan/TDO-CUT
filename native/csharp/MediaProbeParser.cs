using System.Globalization;
using System.Text.Json;

namespace TdoCut.DesktopHost;

public readonly record struct RationalFraction(
    long Numerator,
    long Denominator,
    double Value,
    bool IsValid
);

public sealed record MediaRotationInfo(
    int AngleDegrees,
    bool IsRotated90Or270,
    string Source
);

public sealed record MediaHdrMetadata(
    bool IsHdr,
    string Format,
    string ColorSpace,
    string ColorTransfer,
    string ColorPrimaries,
    string ColorRange,
    int BitDepth,
    int? MaxContentLightLevel,
    int? MaxFrameAverageLightLevel,
    string? MasteringDisplaySummary
);

public sealed record ProbedVideoStream(
    int Index,
    string CodecName,
    string CodecLongName,
    string Profile,
    int Width,
    int Height,
    int DisplayWidth,
    int DisplayHeight,
    string PixelFormat,
    RationalFraction RFrameRate,
    RationalFraction AvgFrameRate,
    double EffectiveFps,
    double DurationSec,
    long? BitRateBps,
    long? FrameCount,
    string SampleAspectRatio,
    string DisplayAspectRatio,
    string FieldOrder,
    MediaRotationInfo Rotation,
    MediaHdrMetadata Hdr
);

public sealed record ProbedAudioStream(
    int Index,
    string CodecName,
    string CodecLongName,
    int SampleRateHz,
    int Channels,
    string ChannelLayout,
    string SampleFormat,
    long? BitRateBps,
    double DurationSec,
    string? Language,
    bool IsDefault
);

public sealed record MediaProbeResult(
    string FormatName,
    string FormatLongName,
    double DurationSec,
    long SizeBytes,
    long? OverallBitRateBps,
    IReadOnlyList<ProbedVideoStream> VideoStreams,
    IReadOnlyList<ProbedAudioStream> AudioStreams,
    IReadOnlyDictionary<string, string> FormatTags)
{
    public ProbedVideoStream? PrimaryVideo => VideoStreams.Count > 0 ? VideoStreams[0] : null;
    public ProbedAudioStream? PrimaryAudio => AudioStreams.Count > 0 ? AudioStreams[0] : null;
}

/// <summary>
/// Structured parser for ffprobe JSON output (-show_format -show_streams), including
/// rational FPS parsing ("30000/1001"), pixel format bit-depth inference, rotation
/// display matrix extraction, and HDR10/HLG/Dolby Vision metadata detection.
/// </summary>
public static class MediaProbeParser
{
    public static RationalFraction ParseRational(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
        {
            return new RationalFraction(0, 0, 0.0, false);
        }

        var trimmed = raw.Trim();
        var slashIdx = trimmed.IndexOf('/');
        if (slashIdx < 0)
        {
            if (double.TryParse(trimmed, NumberStyles.Float, CultureInfo.InvariantCulture, out var scalar) &&
                double.IsFinite(scalar) && scalar > 0.0)
            {
                var rounded = (long)Math.Round(scalar * 1000.0, MidpointRounding.AwayFromZero);
                return new RationalFraction(rounded, 1000, scalar, true);
            }
            return new RationalFraction(0, 0, 0.0, false);
        }

        var numPart = trimmed[..slashIdx].Trim();
        var denPart = trimmed[(slashIdx + 1)..].Trim();
        if (!long.TryParse(numPart, NumberStyles.Integer, CultureInfo.InvariantCulture, out var num) ||
            !long.TryParse(denPart, NumberStyles.Integer, CultureInfo.InvariantCulture, out var den) ||
            den <= 0 || num <= 0)
        {
            return new RationalFraction(0, 0, 0.0, false);
        }

        return new RationalFraction(num, den, (double)num / den, true);
    }

    public static bool TryParseFfprobeJson(
        string json,
        out MediaProbeResult? result,
        out string? error)
    {
        result = null;
        error = null;
        try
        {
            result = ParseFfprobeJson(json);
            return true;
        }
        catch (Exception ex) when (ex is JsonException or FormatException or ArgumentException)
        {
            error = ex.Message;
            return false;
        }
    }

    public static MediaProbeResult ParseFfprobeJson(string json)
    {
        if (string.IsNullOrWhiteSpace(json))
        {
            throw new ArgumentException("ffprobe JSON input is empty.", nameof(json));
        }

        using var doc = JsonDocument.Parse(json);
        var root = doc.RootElement;
        if (root.ValueKind != JsonValueKind.Object)
        {
            throw new FormatException("ffprobe JSON root must be an object.");
        }

        var formatName = string.Empty;
        var formatLongName = string.Empty;
        double formatDuration = 0.0;
        long sizeBytes = 0;
        long? overallBitRate = null;
        var formatTags = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);

        if (root.TryGetProperty("format", out var formatEl) && formatEl.ValueKind == JsonValueKind.Object)
        {
            formatName = ReadString(formatEl, "format_name");
            formatLongName = ReadString(formatEl, "format_long_name");
            formatDuration = ReadDouble(formatEl, "duration") ?? 0.0;
            sizeBytes = ReadLong(formatEl, "size") ?? 0;
            overallBitRate = ReadLong(formatEl, "bit_rate");
            ReadTags(formatEl, formatTags);
        }

        var videoStreams = new List<ProbedVideoStream>();
        var audioStreams = new List<ProbedAudioStream>();

        if (root.TryGetProperty("streams", out var streamsEl) && streamsEl.ValueKind == JsonValueKind.Array)
        {
            foreach (var stream in streamsEl.EnumerateArray())
            {
                if (stream.ValueKind != JsonValueKind.Object) continue;
                var codecType = ReadString(stream, "codec_type");
                if (codecType.Equals("video", StringComparison.OrdinalIgnoreCase))
                {
                    videoStreams.Add(ParseVideoStream(stream, formatDuration));
                }
                else if (codecType.Equals("audio", StringComparison.OrdinalIgnoreCase))
                {
                    audioStreams.Add(ParseAudioStream(stream, formatDuration));
                }
            }
        }

        if (formatDuration <= 0.0)
        {
            var maxVideoDur = videoStreams.Count > 0 ? videoStreams.Max(v => v.DurationSec) : 0.0;
            var maxAudioDur = audioStreams.Count > 0 ? audioStreams.Max(a => a.DurationSec) : 0.0;
            formatDuration = Math.Max(maxVideoDur, maxAudioDur);
        }

        return new MediaProbeResult(
            FormatName: formatName,
            FormatLongName: formatLongName,
            DurationSec: formatDuration,
            SizeBytes: sizeBytes,
            OverallBitRateBps: overallBitRate,
            VideoStreams: videoStreams,
            AudioStreams: audioStreams,
            FormatTags: formatTags
        );
    }

    private static ProbedVideoStream ParseVideoStream(JsonElement stream, double fallbackDuration)
    {
        var index = ReadInt(stream, "index") ?? 0;
        var codecName = ReadString(stream, "codec_name");
        var codecLongName = ReadString(stream, "codec_long_name");
        var profile = ReadString(stream, "profile");
        var width = ReadInt(stream, "width") ?? 0;
        var height = ReadInt(stream, "height") ?? 0;
        var pixFmt = ReadString(stream, "pix_fmt");

        var rFrameRate = ParseRational(ReadString(stream, "r_frame_rate"));
        var avgFrameRate = ParseRational(ReadString(stream, "avg_frame_rate"));
        var effectiveFps = avgFrameRate.IsValid
            ? avgFrameRate.Value
            : (rFrameRate.IsValid ? rFrameRate.Value : 0.0);

        var duration = ReadDouble(stream, "duration") ?? fallbackDuration;
        var bitRate = ReadLong(stream, "bit_rate");
        var nbFrames = ReadLong(stream, "nb_frames");
        var sar = ReadString(stream, "sample_aspect_ratio", "1:1");
        var dar = ReadString(stream, "display_aspect_ratio");
        var fieldOrder = ReadString(stream, "field_order", "progressive");

        var rotation = ParseRotation(stream);
        var displayWidth = rotation.IsRotated90Or270 ? height : width;
        var displayHeight = rotation.IsRotated90Or270 ? width : height;
        var hdr = ParseHdrMetadata(stream, pixFmt);

        return new ProbedVideoStream(
            Index: index,
            CodecName: codecName,
            CodecLongName: codecLongName,
            Profile: profile,
            Width: width,
            Height: height,
            DisplayWidth: displayWidth,
            DisplayHeight: displayHeight,
            PixelFormat: pixFmt,
            RFrameRate: rFrameRate,
            AvgFrameRate: avgFrameRate,
            EffectiveFps: effectiveFps,
            DurationSec: duration,
            BitRateBps: bitRate,
            FrameCount: nbFrames,
            SampleAspectRatio: sar,
            DisplayAspectRatio: dar,
            FieldOrder: fieldOrder,
            Rotation: rotation,
            Hdr: hdr
        );
    }

    private static ProbedAudioStream ParseAudioStream(JsonElement stream, double fallbackDuration)
    {
        var index = ReadInt(stream, "index") ?? 0;
        var codecName = ReadString(stream, "codec_name");
        var codecLongName = ReadString(stream, "codec_long_name");
        var sampleRate = ReadInt(stream, "sample_rate") ?? 0;
        var channels = ReadInt(stream, "channels") ?? 0;
        var layout = ReadString(stream, "channel_layout");
        var sampleFmt = ReadString(stream, "sample_fmt");
        var bitRate = ReadLong(stream, "bit_rate");
        var duration = ReadDouble(stream, "duration") ?? fallbackDuration;

        var tags = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        ReadTags(stream, tags);
        tags.TryGetValue("language", out var language);

        var isDefault = false;
        if (stream.TryGetProperty("disposition", out var dispEl) && dispEl.ValueKind == JsonValueKind.Object)
        {
            isDefault = (ReadInt(dispEl, "default") ?? 0) == 1;
        }

        return new ProbedAudioStream(
            Index: index,
            CodecName: codecName,
            CodecLongName: codecLongName,
            SampleRateHz: sampleRate,
            Channels: channels,
            ChannelLayout: layout,
            SampleFormat: sampleFmt,
            BitRateBps: bitRate,
            DurationSec: duration,
            Language: language,
            IsDefault: isDefault
        );
    }

    private static MediaRotationInfo ParseRotation(JsonElement stream)
    {
        if (stream.TryGetProperty("side_data_list", out var sideList) && sideList.ValueKind == JsonValueKind.Array)
        {
            foreach (var item in sideList.EnumerateArray())
            {
                if (item.ValueKind != JsonValueKind.Object) continue;
                var sdType = ReadString(item, "side_data_type");
                if (sdType.Contains("Display Matrix", StringComparison.OrdinalIgnoreCase))
                {
                    var rot = ReadDouble(item, "rotation");
                    if (rot.HasValue)
                    {
                        var norm = NormalizeRotationAngle(rot.Value);
                        return new MediaRotationInfo(norm, norm is 90 or 270, "side_data:DisplayMatrix");
                    }
                }
            }
        }

        if (stream.TryGetProperty("tags", out var tagsEl) && tagsEl.ValueKind == JsonValueKind.Object)
        {
            var tagRot = ReadDouble(tagsEl, "rotate");
            if (tagRot.HasValue)
            {
                var norm = NormalizeRotationAngle(tagRot.Value);
                return new MediaRotationInfo(norm, norm is 90 or 270, "tags:rotate");
            }
        }

        return new MediaRotationInfo(0, false, "none");
    }

    private static MediaHdrMetadata ParseHdrMetadata(JsonElement stream, string pixFmt)
    {
        var colorSpace = ReadString(stream, "color_space");
        var colorTransfer = ReadString(stream, "color_transfer");
        var colorPrimaries = ReadString(stream, "color_primaries");
        var colorRange = ReadString(stream, "color_range", "tv");
        var rawBitDepth = ReadInt(stream, "bits_per_raw_sample");
        var bitDepth = rawBitDepth is > 0 ? rawBitDepth.Value : InferBitDepthFromPixelFormat(pixFmt);

        int? maxCll = null;
        int? maxFall = null;
        string? masteringSummary = null;
        var hasDolbyVision = false;
        var hasHdr10Plus = false;

        if (stream.TryGetProperty("side_data_list", out var sideList) && sideList.ValueKind == JsonValueKind.Array)
        {
            foreach (var item in sideList.EnumerateArray())
            {
                if (item.ValueKind != JsonValueKind.Object) continue;
                var sdType = ReadString(item, "side_data_type");

                if (sdType.Contains("Content light level", StringComparison.OrdinalIgnoreCase))
                {
                    maxCll = ReadInt(item, "max_content");
                    maxFall = ReadInt(item, "max_average");
                }
                else if (sdType.Contains("Mastering display", StringComparison.OrdinalIgnoreCase))
                {
                    var minLum = ReadString(item, "min_luminance");
                    var maxLum = ReadString(item, "max_luminance");
                    masteringSummary = string.IsNullOrEmpty(maxLum)
                        ? sdType
                        : $"min={minLum},max={maxLum}";
                }
                else if (sdType.Contains("DOVI", StringComparison.OrdinalIgnoreCase) ||
                         sdType.Contains("Dolby Vision", StringComparison.OrdinalIgnoreCase))
                {
                    hasDolbyVision = true;
                }
                else if (sdType.Contains("SMPTE2094", StringComparison.OrdinalIgnoreCase) ||
                         sdType.Contains("HDR10+", StringComparison.OrdinalIgnoreCase))
                {
                    hasHdr10Plus = true;
                }
            }
        }

        var isPq = colorTransfer.Equals("smpte2084", StringComparison.OrdinalIgnoreCase);
        var isHlg = colorTransfer.Equals("arib-std-b67", StringComparison.OrdinalIgnoreCase);
        var isHdr = isPq || isHlg || hasDolbyVision || hasHdr10Plus ||
                    (colorPrimaries.Equals("bt2020", StringComparison.OrdinalIgnoreCase) && bitDepth >= 10);

        var format = "SDR";
        if (hasDolbyVision) format = "DolbyVision";
        else if (hasHdr10Plus) format = "HDR10+";
        else if (isPq) format = "HDR10";
        else if (isHlg) format = "HLG";
        else if (isHdr) format = "HDR";

        return new MediaHdrMetadata(
            IsHdr: isHdr,
            Format: format,
            ColorSpace: colorSpace,
            ColorTransfer: colorTransfer,
            ColorPrimaries: colorPrimaries,
            ColorRange: colorRange,
            BitDepth: bitDepth,
            MaxContentLightLevel: maxCll,
            MaxFrameAverageLightLevel: maxFall,
            MasteringDisplaySummary: masteringSummary
        );
    }

    private static int InferBitDepthFromPixelFormat(string pixFmt)
    {
        if (string.IsNullOrWhiteSpace(pixFmt)) return 8;
        var lower = pixFmt.ToLowerInvariant();
        if (lower.Contains("16le", StringComparison.Ordinal) ||
            lower.Contains("16be", StringComparison.Ordinal) ||
            lower.Contains("p016", StringComparison.Ordinal) ||
            lower.Contains("p216", StringComparison.Ordinal) ||
            lower.Contains("p416", StringComparison.Ordinal) ||
            lower.Contains("rgb48", StringComparison.Ordinal) ||
            lower.Contains("rgba64", StringComparison.Ordinal)) return 16;
        if (lower.Contains("12le", StringComparison.Ordinal) ||
            lower.Contains("12be", StringComparison.Ordinal) ||
            lower.Contains("p012", StringComparison.Ordinal) ||
            lower.Contains("p212", StringComparison.Ordinal) ||
            lower.Contains("p412", StringComparison.Ordinal)) return 12;
        if (lower.Contains("10le", StringComparison.Ordinal) ||
            lower.Contains("10be", StringComparison.Ordinal) ||
            lower.Contains("p010", StringComparison.Ordinal) ||
            lower.Contains("p210", StringComparison.Ordinal) ||
            lower.Contains("p410", StringComparison.Ordinal) ||
            lower.Contains("x2rgb10", StringComparison.Ordinal)) return 10;
        return 8;
    }

    private static int NormalizeRotationAngle(double angle)
    {
        var snapped = (int)Math.Round(angle, MidpointRounding.AwayFromZero);
        var mod = ((snapped % 360) + 360) % 360;
        return mod;
    }

    private static void ReadTags(JsonElement parent, Dictionary<string, string> target)
    {
        if (!parent.TryGetProperty("tags", out var tagsEl) || tagsEl.ValueKind != JsonValueKind.Object)
        {
            return;
        }
        foreach (var prop in tagsEl.EnumerateObject())
        {
            if (prop.Value.ValueKind == JsonValueKind.String)
            {
                target[prop.Name] = prop.Value.GetString() ?? string.Empty;
            }
            else if (prop.Value.ValueKind is JsonValueKind.Number or JsonValueKind.True or JsonValueKind.False)
            {
                target[prop.Name] = prop.Value.ToString();
            }
        }
    }

    private static string ReadString(JsonElement obj, string name, string fallback = "")
    {
        if (!obj.TryGetProperty(name, out var el)) return fallback;
        return el.ValueKind == JsonValueKind.String ? (el.GetString() ?? fallback) : fallback;
    }

    private static int? ReadInt(JsonElement obj, string name)
    {
        if (!obj.TryGetProperty(name, out var el)) return null;
        if (el.ValueKind == JsonValueKind.Number && el.TryGetInt32(out var num)) return num;
        if (el.ValueKind == JsonValueKind.String &&
            int.TryParse(el.GetString(), NumberStyles.Integer, CultureInfo.InvariantCulture, out var parsed))
        {
            return parsed;
        }
        return null;
    }

    private static long? ReadLong(JsonElement obj, string name)
    {
        if (!obj.TryGetProperty(name, out var el)) return null;
        if (el.ValueKind == JsonValueKind.Number && el.TryGetInt64(out var num)) return num;
        if (el.ValueKind == JsonValueKind.String &&
            long.TryParse(el.GetString(), NumberStyles.Integer, CultureInfo.InvariantCulture, out var parsed))
        {
            return parsed;
        }
        return null;
    }

    private static double? ReadDouble(JsonElement obj, string name)
    {
        if (!obj.TryGetProperty(name, out var el)) return null;
        if (el.ValueKind == JsonValueKind.Number && el.TryGetDouble(out var num) && double.IsFinite(num)) return num;
        if (el.ValueKind == JsonValueKind.String &&
            double.TryParse(el.GetString(), NumberStyles.Float, CultureInfo.InvariantCulture, out var parsed) &&
            double.IsFinite(parsed))
        {
            return parsed;
        }
        return null;
    }
}
