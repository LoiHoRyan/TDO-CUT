using System.Globalization;

namespace TdoCut.DesktopHost;

public enum DeliveryPlatform
{
    TikTokShortsVertical,
    YouTube1080p,
    YouTube4k,
    PodcastWeb,
    ArchiveProRes
}

public sealed record RenderPresetDefinition(
    string Id,
    string DisplayName,
    DeliveryPlatform Platform,
    string Container,
    string AspectRatio,
    int Width,
    int Height,
    int Fps,
    string VideoCodec,
    string VideoProfile,
    string PixelFormat,
    int VideoBitrateKbps,
    int MaxBitrateKbps,
    int BufferSizeKbps,
    int GopSizeFrames,
    int BFrames,
    string AudioCodec,
    int AudioBitrateKbps,
    int AudioSampleRateHz,
    int AudioChannels,
    double TargetLoudnessLufs,
    double TruePeakDbtp,
    bool IsIntraOnly
);

public sealed record RenderPresetValidationIssue(
    string Code,
    bool IsError,
    string Message
);

public sealed record RenderPresetValidationResult(
    bool IsValid,
    IReadOnlyList<RenderPresetValidationIssue> Issues
);

/// <summary>
/// Catalog of platform delivery render presets (TikTok/Shorts 9:16, YouTube 1080p/4K,
/// Podcast/Web, and ProRes-equivalent archive) with bitrate, GOP, and audio validation.
/// </summary>
public static class RenderPresetCatalog
{
    private static readonly IReadOnlyList<RenderPresetDefinition> Presets = new[]
    {
        new RenderPresetDefinition(
            Id: "tiktok_shorts_9x16",
            DisplayName: "TikTok / Vertical Shorts 1080x1920",
            Platform: DeliveryPlatform.TikTokShortsVertical,
            Container: "mp4",
            AspectRatio: "9:16",
            Width: 1080,
            Height: 1920,
            Fps: 30,
            VideoCodec: "libx264",
            VideoProfile: "high",
            PixelFormat: "yuv420p",
            VideoBitrateKbps: 12000,
            MaxBitrateKbps: 16000,
            BufferSizeKbps: 24000,
            GopSizeFrames: 60,
            BFrames: 2,
            AudioCodec: "aac",
            AudioBitrateKbps: 192,
            AudioSampleRateHz: 48000,
            AudioChannels: 2,
            TargetLoudnessLufs: -14.0,
            TruePeakDbtp: -1.0,
            IsIntraOnly: false
        ),
        new RenderPresetDefinition(
            Id: "youtube_1080p",
            DisplayName: "YouTube 1080p Full HD",
            Platform: DeliveryPlatform.YouTube1080p,
            Container: "mp4",
            AspectRatio: "16:9",
            Width: 1920,
            Height: 1080,
            Fps: 30,
            VideoCodec: "libx264",
            VideoProfile: "high",
            PixelFormat: "yuv420p",
            VideoBitrateKbps: 15000,
            MaxBitrateKbps: 20000,
            BufferSizeKbps: 30000,
            GopSizeFrames: 15,
            BFrames: 2,
            AudioCodec: "aac",
            AudioBitrateKbps: 320,
            AudioSampleRateHz: 48000,
            AudioChannels: 2,
            TargetLoudnessLufs: -14.0,
            TruePeakDbtp: -1.0,
            IsIntraOnly: false
        ),
        new RenderPresetDefinition(
            Id: "youtube_4k",
            DisplayName: "YouTube 4K UHD",
            Platform: DeliveryPlatform.YouTube4k,
            Container: "mp4",
            AspectRatio: "16:9",
            Width: 3840,
            Height: 2160,
            Fps: 30,
            VideoCodec: "libx265",
            VideoProfile: "main",
            PixelFormat: "yuv420p",
            VideoBitrateKbps: 45000,
            MaxBitrateKbps: 60000,
            BufferSizeKbps: 90000,
            GopSizeFrames: 15,
            BFrames: 2,
            AudioCodec: "aac",
            AudioBitrateKbps: 320,
            AudioSampleRateHz: 48000,
            AudioChannels: 2,
            TargetLoudnessLufs: -14.0,
            TruePeakDbtp: -1.0,
            IsIntraOnly: false
        ),
        new RenderPresetDefinition(
            Id: "podcast_web",
            DisplayName: "Podcast & Web Delivery 720p",
            Platform: DeliveryPlatform.PodcastWeb,
            Container: "mp4",
            AspectRatio: "16:9",
            Width: 1280,
            Height: 720,
            Fps: 30,
            VideoCodec: "libx264",
            VideoProfile: "main",
            PixelFormat: "yuv420p",
            VideoBitrateKbps: 3500,
            MaxBitrateKbps: 5000,
            BufferSizeKbps: 7500,
            GopSizeFrames: 60,
            BFrames: 2,
            AudioCodec: "aac",
            AudioBitrateKbps: 192,
            AudioSampleRateHz: 48000,
            AudioChannels: 2,
            TargetLoudnessLufs: -16.0,
            TruePeakDbtp: -1.5,
            IsIntraOnly: false
        ),
        new RenderPresetDefinition(
            Id: "archive_prores",
            DisplayName: "Archive Mezzanine ProRes 422 HQ Equivalent",
            Platform: DeliveryPlatform.ArchiveProRes,
            Container: "mov",
            AspectRatio: "16:9",
            Width: 1920,
            Height: 1080,
            Fps: 30,
            VideoCodec: "prores_ks",
            VideoProfile: "3",
            PixelFormat: "yuv422p10le",
            VideoBitrateKbps: 147000,
            MaxBitrateKbps: 220000,
            BufferSizeKbps: 220000,
            GopSizeFrames: 1,
            BFrames: 0,
            AudioCodec: "pcm_s24le",
            AudioBitrateKbps: 2304,
            AudioSampleRateHz: 48000,
            AudioChannels: 2,
            TargetLoudnessLufs: -23.0,
            TruePeakDbtp: -1.0,
            IsIntraOnly: true
        )
    };

    public static IReadOnlyList<RenderPresetDefinition> GetAllPresets() => Presets;

    public static bool TryGetPreset(string id, out RenderPresetDefinition? preset)
    {
        preset = Presets.FirstOrDefault(p => p.Id.Equals(id, StringComparison.OrdinalIgnoreCase));
        return preset is not null;
    }

    public static RenderPresetDefinition GetByPlatform(DeliveryPlatform platform)
    {
        return Presets.First(p => p.Platform == platform);
    }

    public static RenderPresetValidationResult ValidatePreset(RenderPresetDefinition preset)
    {
        ArgumentNullException.ThrowIfNull(preset);
        var issues = new List<RenderPresetValidationIssue>();

        if (preset.Width <= 0 || preset.Height <= 0 || preset.Width % 2 != 0 || preset.Height % 2 != 0)
        {
            issues.Add(new RenderPresetValidationIssue(
                "INVALID_DIMENSIONS",
                true,
                $"Dimensions {preset.Width}x{preset.Height} must be positive even integers."));
        }

        if (preset.Fps is < 1 or > 240)
        {
            issues.Add(new RenderPresetValidationIssue(
                "INVALID_FPS",
                true,
                $"FPS {preset.Fps} must be between 1 and 240."));
        }

        if (preset.Platform == DeliveryPlatform.TikTokShortsVertical && preset.Height <= preset.Width)
        {
            issues.Add(new RenderPresetValidationIssue(
                "NON_VERTICAL_SHORTS",
                true,
                "Vertical Shorts preset requires Height > Width (9:16)."));
        }

        if (preset.Platform == DeliveryPlatform.YouTube4k && (preset.Width < 3840 || preset.Height < 2160))
        {
            issues.Add(new RenderPresetValidationIssue(
                "BELOW_4K_RESOLUTION",
                true,
                "YouTube 4K preset requires at least 3840x2160 resolution."));
        }

        var isProRes = preset.VideoCodec.Equals("prores_ks", StringComparison.OrdinalIgnoreCase);
        if (isProRes && !preset.Container.Equals("mov", StringComparison.OrdinalIgnoreCase))
        {
            issues.Add(new RenderPresetValidationIssue(
                "CONTAINER_CODEC_MISMATCH",
                true,
                "ProRes mezzanine video requires 'mov' container."));
        }

        if (preset.AudioCodec.StartsWith("pcm_", StringComparison.OrdinalIgnoreCase) &&
            preset.Container.Equals("mp4", StringComparison.OrdinalIgnoreCase))
        {
            issues.Add(new RenderPresetValidationIssue(
                "PCM_IN_MP4_UNSUPPORTED",
                true,
                "Uncompressed PCM audio is incompatible with MP4; use MOV container or AAC audio."));
        }

        // Video bitrate & VBV validation
        var minBitrate = preset.Platform switch
        {
            DeliveryPlatform.ArchiveProRes => 45000,
            DeliveryPlatform.YouTube4k => 20000,
            DeliveryPlatform.YouTube1080p => 6000,
            DeliveryPlatform.TikTokShortsVertical => 4000,
            DeliveryPlatform.PodcastWeb => 1000,
            _ => 500
        };
        if (preset.VideoBitrateKbps < minBitrate)
        {
            issues.Add(new RenderPresetValidationIssue(
                "VIDEO_BITRATE_TOO_LOW",
                true,
                $"Video bitrate {preset.VideoBitrateKbps} kbps is below platform minimum {minBitrate} kbps."));
        }
        if (preset.MaxBitrateKbps < preset.VideoBitrateKbps)
        {
            issues.Add(new RenderPresetValidationIssue(
                "MAX_BITRATE_BELOW_TARGET",
                true,
                $"MaxBitrateKbps ({preset.MaxBitrateKbps}) cannot be lower than VideoBitrateKbps ({preset.VideoBitrateKbps})."));
        }
        if (preset.BufferSizeKbps < preset.MaxBitrateKbps)
        {
            issues.Add(new RenderPresetValidationIssue(
                "VBV_BUFFER_TOO_SMALL",
                true,
                $"BufferSizeKbps ({preset.BufferSizeKbps}) must be >= MaxBitrateKbps ({preset.MaxBitrateKbps})."));
        }

        // GOP validation
        if (preset.IsIntraOnly || isProRes)
        {
            if (preset.GopSizeFrames != 1 || preset.BFrames != 0)
            {
                issues.Add(new RenderPresetValidationIssue(
                    "INTRA_GOP_INVALID",
                    true,
                    "Intra-only / ProRes presets require GopSizeFrames=1 and BFrames=0."));
            }
        }
        else
        {
            if (preset.GopSizeFrames < 1)
            {
                issues.Add(new RenderPresetValidationIssue(
                    "INVALID_GOP_SIZE",
                    true,
                    "GopSizeFrames must be >= 1."));
            }
            else if (preset.GopSizeFrames > preset.Fps * 2)
            {
                issues.Add(new RenderPresetValidationIssue(
                    "GOP_EXCEEDS_TWO_SECONDS",
                    false,
                    $"GOP size {preset.GopSizeFrames} exceeds 2s keyframe interval ({preset.Fps * 2} frames) recommended for streaming platforms."));
            }
        }

        // Audio validation
        if (preset.AudioSampleRateHz is not (44100 or 48000))
        {
            issues.Add(new RenderPresetValidationIssue(
                "UNSUPPORTED_AUDIO_SAMPLE_RATE",
                true,
                $"Audio sample rate {preset.AudioSampleRateHz} Hz must be 44100 or 48000 Hz."));
        }
        if (preset.AudioChannels is < 1 or > 2)
        {
            issues.Add(new RenderPresetValidationIssue(
                "UNSUPPORTED_AUDIO_CHANNELS",
                true,
                $"Audio channels {preset.AudioChannels} must be 1 (mono) or 2 (stereo)."));
        }
        if (preset.AudioCodec.Equals("aac", StringComparison.OrdinalIgnoreCase) &&
            (preset.AudioBitrateKbps < 96 || preset.AudioBitrateKbps > 512))
        {
            issues.Add(new RenderPresetValidationIssue(
                "AAC_BITRATE_OUT_OF_RANGE",
                true,
                $"AAC audio bitrate {preset.AudioBitrateKbps} kbps must be between 96 and 512 kbps."));
        }

        if (!double.IsFinite(preset.TargetLoudnessLufs) ||
            !double.IsFinite(preset.TruePeakDbtp) ||
            preset.TargetLoudnessLufs is < -30.0 or > -6.0 ||
            preset.TruePeakDbtp > 0.0)
        {
            issues.Add(new RenderPresetValidationIssue(
                "INVALID_LOUDNESS_TARGET",
                true,
                "Target loudness must be between -30 and -6 LUFS with true peak <= 0 dBTP."));
        }

        var hasError = issues.Any(i => i.IsError);
        return new RenderPresetValidationResult(!hasError, issues);
    }

    public static IReadOnlyList<string> BuildFfmpegArgs(
        RenderPresetDefinition preset,
        string inputPath,
        string outputPath)
    {
        ArgumentNullException.ThrowIfNull(preset);
        var inv = CultureInfo.InvariantCulture;
        var args = new List<string>
        {
            "-y",
            "-i", inputPath,
            "-vf", $"scale={preset.Width.ToString(inv)}:{preset.Height.ToString(inv)}:force_original_aspect_ratio=decrease,pad={preset.Width.ToString(inv)}:{preset.Height.ToString(inv)}:(ow-iw)/2:(oh-ih)/2",
            "-r", preset.Fps.ToString(inv),
            "-c:v", preset.VideoCodec,
            "-profile:v", preset.VideoProfile,
            "-pix_fmt", preset.PixelFormat,
            "-g", preset.GopSizeFrames.ToString(inv)
        };

        if (!preset.IsIntraOnly && !preset.VideoCodec.Equals("prores_ks", StringComparison.OrdinalIgnoreCase))
        {
            args.Add("-bf");
            args.Add(preset.BFrames.ToString(inv));
            args.Add("-b:v");
            args.Add($"{preset.VideoBitrateKbps.ToString(inv)}k");
            args.Add("-maxrate");
            args.Add($"{preset.MaxBitrateKbps.ToString(inv)}k");
            args.Add("-bufsize");
            args.Add($"{preset.BufferSizeKbps.ToString(inv)}k");
        }

        args.Add("-c:a");
        args.Add(preset.AudioCodec);
        if (!preset.AudioCodec.StartsWith("pcm_", StringComparison.OrdinalIgnoreCase))
        {
            args.Add("-b:a");
            args.Add($"{preset.AudioBitrateKbps.ToString(inv)}k");
        }
        args.Add("-ar");
        args.Add(preset.AudioSampleRateHz.ToString(inv));
        args.Add("-ac");
        args.Add(preset.AudioChannels.ToString(inv));

        if (preset.Container.Equals("mp4", StringComparison.OrdinalIgnoreCase))
        {
            args.Add("-movflags");
            args.Add("+faststart");
        }

        args.Add(outputPath);
        return args;
    }
}
