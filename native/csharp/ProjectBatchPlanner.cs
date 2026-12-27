using System.Globalization;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace TdoCut.DesktopHost;

[JsonConverter(typeof(JsonStringEnumConverter))]
public enum BatchRenderIssueSeverity
{
    Info,
    Warning,
    Error
}

public sealed record BatchValidationIssue(
    [property: JsonPropertyName("code")] string Code,
    [property: JsonPropertyName("severity")] BatchRenderIssueSeverity Severity,
    [property: JsonPropertyName("clipId")] string ClipId,
    [property: JsonPropertyName("message")] string Message
);

public sealed record BatchRenderJob(
    [property: JsonPropertyName("index")] int Index,
    [property: JsonPropertyName("clipId")] string ClipId,
    [property: JsonPropertyName("clipName")] string ClipName,
    [property: JsonPropertyName("trackIndex")] int TrackIndex,
    [property: JsonPropertyName("startTimeSec")] double StartTimeSec,
    [property: JsonPropertyName("durationSec")] double DurationSec,
    [property: JsonPropertyName("inputPath")] string InputPath,
    [property: JsonPropertyName("outputPath")] string OutputPath,
    [property: JsonPropertyName("ffmpegArgs")] IReadOnlyList<string> FfmpegArgs,
    [property: JsonPropertyName("clipHash64")] ulong ClipHash64,
    [property: JsonPropertyName("deterministicKey")] string DeterministicKey
);

public sealed record BatchRenderManifest(
    [property: JsonPropertyName("projectId")] string ProjectId,
    [property: JsonPropertyName("projectName")] string ProjectName,
    [property: JsonPropertyName("aspectRatio")] string AspectRatio,
    [property: JsonPropertyName("width")] int Width,
    [property: JsonPropertyName("height")] int Height,
    [property: JsonPropertyName("fps")] int Fps,
    [property: JsonPropertyName("outputDirectory")] string OutputDirectory,
    [property: JsonPropertyName("totalDurationSec")] double TotalDurationSec,
    [property: JsonPropertyName("isReadyToRender")] bool IsReadyToRender,
    [property: JsonPropertyName("issues")] IReadOnlyList<BatchValidationIssue> Issues,
    [property: JsonPropertyName("jobs")] IReadOnlyList<BatchRenderJob> Jobs,
    [property: JsonPropertyName("manifestHash")] string ManifestHash
);

public sealed record BatchPlannerOptions(
    string OutputDirectory = "./out",
    int Fps = 30,
    bool VerifyMediaFilesOnDisk = true,
    bool IncludeAudioTracks = false,
    double OverlapToleranceSec = 1e-4,
    double GapWarningThresholdSec = 0.05
);

/// <summary>
/// Plans deterministic multi-clip batch render jobs, validates timeline overlap and missing-media
/// heuristics, and emits canonical batch render manifests.
/// </summary>
public static class ProjectBatchPlanner
{
    private static readonly JsonSerializerOptions CompactJsonOpts = new()
    {
        WriteIndented = false
    };

    private static readonly JsonSerializerOptions PrettyJsonOpts = new()
    {
        WriteIndented = true
    };

    private static readonly HashSet<string> SupportedMediaExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".mp4", ".mov", ".mkv", ".webm", ".avi", ".m4v",
        ".wav", ".mp3", ".aac", ".m4a", ".flac", ".ogg",
        ".png", ".jpg", ".jpeg", ".webp"
    };

    public static BatchRenderManifest PlanFromJson(
        string projectJson,
        BatchPlannerOptions? options = null)
    {
        var opts = NormalizeOptions(options);
        var (doc, validation) = HybridProjectValidator.ValidateJson(projectJson);
        if (doc is null)
        {
            var errIssues = validation.Errors
                .Select(err => new BatchValidationIssue(
                    Code: "PROJECT_JSON_INVALID",
                    Severity: BatchRenderIssueSeverity.Error,
                    ClipId: string.Empty,
                    Message: err))
                .ToList();
            return new BatchRenderManifest(
                ProjectId: string.Empty,
                ProjectName: string.Empty,
                AspectRatio: "16:9",
                Width: 1920,
                Height: 1080,
                Fps: opts.Fps,
                OutputDirectory: opts.OutputDirectory,
                TotalDurationSec: 0.0,
                IsReadyToRender: false,
                Issues: errIssues,
                Jobs: Array.Empty<BatchRenderJob>(),
                ManifestHash: ComputeManifestHash(string.Empty, 1920, 1080, opts.Fps, Array.Empty<BatchRenderJob>())
            );
        }

        var manifest = PlanBatch(doc, opts);
        if (!validation.IsValid)
        {
            var mergedIssues = validation.Errors
                .Select(err => new BatchValidationIssue(
                    Code: "PROJECT_VALIDATION_ERROR",
                    Severity: BatchRenderIssueSeverity.Error,
                    ClipId: string.Empty,
                    Message: err))
                .Concat(manifest.Issues)
                .ToList();
            return manifest with
            {
                IsReadyToRender = false,
                Issues = mergedIssues
            };
        }

        return manifest;
    }

    public static BatchRenderManifest PlanBatch(
        TdoProjectDocument doc,
        BatchPlannerOptions? options = null)
    {
        ArgumentNullException.ThrowIfNull(doc);
        var opts = NormalizeOptions(options);
        var (width, height) = ManagedEdlExporter.ResolveDimensions(doc.AspectRatio);
        var safeClips = (doc.Clips ?? new List<TdoClipRecord>()).Where(c => c is not null).ToList();

        var issues = new List<BatchValidationIssue>();
        if (doc.Clips is null)
        {
            issues.Add(new BatchValidationIssue("NULL_CLIPS", BatchRenderIssueSeverity.Error, string.Empty, "Project clips collection is null."));
        }
        foreach (var c in safeClips)
        {
            if (!double.IsFinite(c.StartTime) || c.StartTime < 0)
            {
                issues.Add(new BatchValidationIssue("INVALID_START_TIME", BatchRenderIssueSeverity.Error, c.Id ?? string.Empty, $"Clip '{c.Id}' has invalid startTime ({c.StartTime})."));
            }
            if (!double.IsFinite(c.Duration) || c.Duration <= 0)
            {
                issues.Add(new BatchValidationIssue("INVALID_DURATION", BatchRenderIssueSeverity.Error, c.Id ?? string.Empty, $"Clip '{c.Id}' must have positive finite duration ({c.Duration})."));
            }
            if (!double.IsFinite(c.Speed) || c.Speed < 0.25 || c.Speed > 4.0)
            {
                issues.Add(new BatchValidationIssue("INVALID_SPEED", BatchRenderIssueSeverity.Error, c.Id ?? string.Empty, $"Clip '{c.Id}' speed ({c.Speed}) is out of range [0.25 .. 4.0]."));
            }
        }
        issues.AddRange(DetectClipOverlaps(safeClips, opts.OverlapToleranceSec));
        issues.AddRange(ValidateMediaHeuristics(safeClips, opts.VerifyMediaFilesOnDisk));
        issues.AddRange(DetectTimelineGapsAndClipAnomalies(safeClips, opts.GapWarningThresholdSec));

        var renderableTracks = opts.IncludeAudioTracks
            ? safeClips.Where(c => c.TrackIndex == 0 || c.TrackIndex == 1)
            : safeClips.Where(c => c.TrackIndex == 0);

        var orderedClips = renderableTracks
            .OrderBy(c => c.TrackIndex)
            .ThenBy(c => c.StartTime)
            .ThenBy(c => c.Id, StringComparer.Ordinal)
            .ToList();

        if (orderedClips.Count == 0)
        {
            issues.Add(new BatchValidationIssue(
                Code: "NO_RENDERABLE_CLIPS",
                Severity: BatchRenderIssueSeverity.Error,
                ClipId: string.Empty,
                Message: "No renderable clips were found on the selected timeline tracks."
            ));
        }

        var jobs = new List<BatchRenderJob>(orderedClips.Count);
        for (var i = 0; i < orderedClips.Count; i++)
        {
            var clip = orderedClips[i];
            var safeId = SanitizeFileToken(string.IsNullOrWhiteSpace(clip.Id) ? $"clip_{i + 1}" : clip.Id);
            var outFileName = $"{i + 1:D4}_{safeId}.mp4";
            var outPath = Path.Combine(opts.OutputDirectory, outFileName);
            var ffmpegArgs = FfmpegBatchLauncher.BuildRenderArgs(
                clip,
                outPath,
                width: width,
                height: height,
                fps: opts.Fps
            );
            var hash64 = ComputeDeterministicClipHash64(clip);
            var key = $"{clip.TrackIndex}:{i + 1:D4}:{safeId}:{hash64:X16}";

            jobs.Add(new BatchRenderJob(
                Index: i + 1,
                ClipId: clip.Id,
                ClipName: clip.Name,
                TrackIndex: clip.TrackIndex,
                StartTimeSec: Math.Round(Math.Max(0.0, clip.StartTime), 4),
                DurationSec: Math.Round(Math.Max(0.0, clip.Duration), 4),
                InputPath: clip.FilePath,
                OutputPath: outPath,
                FfmpegArgs: ffmpegArgs,
                ClipHash64: hash64,
                DeterministicKey: key
            ));
        }

        var totalDuration = safeClips.Count == 0
            ? 0.0
            : Math.Round(safeClips.Max(c =>
                (double.IsFinite(c.StartTime) ? Math.Max(0.0, c.StartTime) : 0.0) +
                (double.IsFinite(c.Duration) ? Math.Max(0.0, c.Duration) : 0.0)), 3);

        var hasError = issues.Any(issue => issue.Severity == BatchRenderIssueSeverity.Error);
        var manifestHash = ComputeManifestHash(doc.Id, width, height, opts.Fps, jobs);

        return new BatchRenderManifest(
            ProjectId: doc.Id,
            ProjectName: doc.Name,
            AspectRatio: string.IsNullOrWhiteSpace(doc.AspectRatio) ? "16:9" : doc.AspectRatio,
            Width: width,
            Height: height,
            Fps: opts.Fps,
            OutputDirectory: opts.OutputDirectory,
            TotalDurationSec: totalDuration,
            IsReadyToRender: !hasError && jobs.Count > 0,
            Issues: issues,
            Jobs: jobs,
            ManifestHash: manifestHash
        );
    }

    public static IReadOnlyList<BatchValidationIssue> DetectClipOverlaps(
        IReadOnlyList<TdoClipRecord> clips,
        double toleranceSec = 1e-4)
    {
        var issues = new List<BatchValidationIssue>();
        var safeTol = Math.Max(0.0, toleranceSec);

        foreach (var trackGroup in clips.GroupBy(c => c.TrackIndex).OrderBy(g => g.Key))
        {
            var ordered = trackGroup
                .OrderBy(c => c.StartTime)
                .ThenBy(c => c.Id, StringComparer.Ordinal)
                .ToList();

            for (var i = 1; i < ordered.Count; i++)
            {
                var prev = ordered[i - 1];
                var cur = ordered[i];
                var prevEnd = prev.StartTime + Math.Max(0.0, prev.Duration);
                var overlap = prevEnd - cur.StartTime;
                if (overlap > safeTol)
                {
                    var severity = trackGroup.Key == 0
                        ? BatchRenderIssueSeverity.Error
                        : BatchRenderIssueSeverity.Warning;
                    issues.Add(new BatchValidationIssue(
                        Code: "CLIP_OVERLAP",
                        Severity: severity,
                        ClipId: cur.Id,
                        Message: FormattableString.Invariant(
                            $"Track {trackGroup.Key} overlap of {overlap:0.###}s between '{prev.Id}' and '{cur.Id}'.")
                    ));
                }
            }
        }

        return issues;
    }

    public static IReadOnlyList<BatchValidationIssue> ValidateMediaHeuristics(
        IReadOnlyList<TdoClipRecord> clips,
        bool verifyMediaFilesOnDisk = true)
    {
        var issues = new List<BatchValidationIssue>();

        foreach (var clip in clips.OrderBy(c => c.TrackIndex).ThenBy(c => c.StartTime).ThenBy(c => c.Id, StringComparer.Ordinal))
        {
            var isSubtitleOrOverlayOnly = clip.TrackIndex >= 2 || clip.MotifConfig is not null;
            if (string.IsNullOrWhiteSpace(clip.FilePath))
            {
                if (!isSubtitleOrOverlayOnly)
                {
                    issues.Add(new BatchValidationIssue(
                        Code: "MISSING_MEDIA_PATH",
                        Severity: BatchRenderIssueSeverity.Error,
                        ClipId: clip.Id,
                        Message: $"Clip '{clip.Id}' on Track {clip.TrackIndex} has no media FilePath."
                    ));
                }
                continue;
            }

            if (clip.FilePath.IndexOfAny(Path.GetInvalidPathChars()) >= 0)
            {
                issues.Add(new BatchValidationIssue(
                    Code: "INVALID_MEDIA_PATH",
                    Severity: BatchRenderIssueSeverity.Error,
                    ClipId: clip.Id,
                    Message: $"Clip '{clip.Id}' contains invalid path characters in '{clip.FilePath}'."
                ));
                continue;
            }

            var isRemoteOrVirtualUri =
                clip.FilePath.StartsWith("http://", StringComparison.OrdinalIgnoreCase) ||
                clip.FilePath.StartsWith("https://", StringComparison.OrdinalIgnoreCase) ||
                clip.FilePath.StartsWith("blob:", StringComparison.OrdinalIgnoreCase) ||
                clip.FilePath.StartsWith("data:", StringComparison.OrdinalIgnoreCase);

            if (isRemoteOrVirtualUri)
            {
                issues.Add(new BatchValidationIssue(
                    Code: "REMOTE_MEDIA_UNLOCALIZED",
                    Severity: BatchRenderIssueSeverity.Warning,
                    ClipId: clip.Id,
                    Message: $"Clip '{clip.Id}' references non-local URI '{clip.FilePath}' which must be cached locally before FFmpeg batch execution."
                ));
                continue;
            }

            var ext = Path.GetExtension(clip.FilePath);
            if (!string.IsNullOrEmpty(ext) && !SupportedMediaExtensions.Contains(ext))
            {
                issues.Add(new BatchValidationIssue(
                    Code: "UNRECOGNIZED_MEDIA_EXTENSION",
                    Severity: BatchRenderIssueSeverity.Warning,
                    ClipId: clip.Id,
                    Message: $"Clip '{clip.Id}' uses uncommon media extension '{ext}'."
                ));
            }

            if (verifyMediaFilesOnDisk && !File.Exists(clip.FilePath))
            {
                issues.Add(new BatchValidationIssue(
                    Code: "MISSING_MEDIA_FILE",
                    Severity: BatchRenderIssueSeverity.Error,
                    ClipId: clip.Id,
                    Message: $"Media file for clip '{clip.Id}' was not found on disk: '{clip.FilePath}'."
                ));
            }
        }

        return issues;
    }

    public static ulong ComputeDeterministicClipHash64(TdoClipRecord clip)
    {
        var inv = CultureInfo.InvariantCulture;
        var payload = string.Join('|',
            clip.Id ?? string.Empty,
            clip.TrackIndex.ToString(inv),
            clip.StartTime.ToString("R", inv),
            clip.Duration.ToString("R", inv),
            clip.SourceIn.ToString("R", inv),
            FfmpegBatchLauncher.NormalizeSpeed(clip.Speed).ToString("R", inv),
            clip.Volume.ToString(inv),
            clip.FilePath ?? string.Empty,
            clip.StabilizeLevel ?? string.Empty,
            clip.EqLowDb.ToString("R", inv),
            clip.EqMidDb.ToString("R", inv),
            clip.EqHighDb.ToString("R", inv)
        );

        const ulong fnvOffset = 14695981039346656037UL;
        const ulong fnvPrime = 1099511628211UL;
        var hash = fnvOffset;
        foreach (var b in Encoding.UTF8.GetBytes(payload))
        {
            hash ^= b;
            hash *= fnvPrime;
        }
        return hash;
    }

    public static string ComputeManifestHash(
        string projectId,
        int width,
        int height,
        int fps,
        IReadOnlyList<BatchRenderJob> jobs)
    {
        var inv = CultureInfo.InvariantCulture;
        var sb = new StringBuilder();
        sb.Append(projectId).Append('|')
          .Append(width.ToString(inv)).Append('x')
          .Append(height.ToString(inv)).Append('@')
          .Append(fps.ToString(inv)).Append('\n');

        foreach (var job in jobs)
        {
            sb.Append(job.Index.ToString(inv)).Append('|')
              .Append(job.DeterministicKey).Append('|')
              .Append(job.OutputPath).Append('|')
              .Append(string.Join('\u001F', job.FfmpegArgs)).Append('\n');
        }

        var digest = SHA256.HashData(Encoding.UTF8.GetBytes(sb.ToString()));
        return Convert.ToHexString(digest).ToLowerInvariant();
    }

    public static string SerializeManifestJson(BatchRenderManifest manifest, bool indented = true)
    {
        return JsonSerializer.Serialize(manifest, indented ? PrettyJsonOpts : CompactJsonOpts);
    }

    private static BatchPlannerOptions NormalizeOptions(BatchPlannerOptions? options)
    {
        var raw = options ?? new BatchPlannerOptions();
        return raw with
        {
            OutputDirectory = string.IsNullOrWhiteSpace(raw.OutputDirectory) ? "./out" : raw.OutputDirectory.Trim(),
            Fps = Math.Clamp(raw.Fps, 1, 240),
            OverlapToleranceSec = Math.Max(0.0, raw.OverlapToleranceSec),
            GapWarningThresholdSec = Math.Max(0.0, raw.GapWarningThresholdSec)
        };
    }

    private static IReadOnlyList<BatchValidationIssue> DetectTimelineGapsAndClipAnomalies(
        IReadOnlyList<TdoClipRecord> clips,
        double gapThresholdSec)
    {
        var issues = new List<BatchValidationIssue>();
        var track0 = clips
            .Where(c => c.TrackIndex == 0)
            .OrderBy(c => c.StartTime)
            .ThenBy(c => c.Id, StringComparer.Ordinal)
            .ToList();

        double cursor = 0.0;
        foreach (var clip in track0)
        {
            var gap = clip.StartTime - cursor;
            if (gap > gapThresholdSec)
            {
                issues.Add(new BatchValidationIssue(
                    Code: "TIMELINE_GAP",
                    Severity: BatchRenderIssueSeverity.Warning,
                    ClipId: clip.Id,
                    Message: FormattableString.Invariant(
                        $"Track 0 has a {gap:0.###}s gap before clip '{clip.Id}' at {clip.StartTime:0.###}s.")
                ));
            }
            cursor = Math.Max(cursor, clip.StartTime + Math.Max(0.0, clip.Duration));

            if (clip.Volume <= 0)
            {
                issues.Add(new BatchValidationIssue(
                    Code: "SILENT_PRIMARY_CLIP",
                    Severity: BatchRenderIssueSeverity.Info,
                    ClipId: clip.Id,
                    Message: $"Track 0 clip '{clip.Id}' has volume={clip.Volume}%."
                ));
            }
            if (clip.Speed < 0.5 || clip.Speed > 2.0)
            {
                issues.Add(new BatchValidationIssue(
                    Code: "EXTREME_CLIP_SPEED",
                    Severity: BatchRenderIssueSeverity.Info,
                    ClipId: clip.Id,
                    Message: FormattableString.Invariant(
                        $"Clip '{clip.Id}' uses {clip.Speed:0.##}x speed; multi-stage atempo chaining will be applied.")
                ));
            }
        }

        return issues;
    }

    private static string SanitizeFileToken(string raw)
    {
        var sb = new StringBuilder(raw.Length);
        foreach (var ch in raw)
        {
            if (char.IsLetterOrDigit(ch) || ch == '-' || ch == '_')
            {
                sb.Append(ch);
            }
            else
            {
                sb.Append('_');
            }
        }
        return sb.Length > 0 ? sb.ToString() : "clip";
    }

    public sealed record EqualSplitSegment(
        [property: JsonPropertyName("index")] int Index,
        [property: JsonPropertyName("startTimeSec")] double StartTimeSec,
        [property: JsonPropertyName("durationSec")] double DurationSec
    );

    public static IReadOnlyList<EqualSplitSegment> PlanEqualSplitIntervals(
        double startTimeSec,
        double totalDurationSec,
        int parts,
        double minSegmentSec = 0.08)
    {
        if (!double.IsFinite(totalDurationSec) || totalDurationSec <= 0 || !double.IsFinite(startTimeSec))
        {
            return Array.Empty<EqualSplitSegment>();
        }
        var safeMin = Math.Max(0.02, minSegmentSec);
        var reqParts = Math.Clamp(parts, 2, 50);
        var feasible = totalDurationSec >= safeMin * 2.0
            ? Math.Clamp(reqParts, 2, Math.Max(2, (int)Math.Floor(totalDurationSec / safeMin)))
            : 1;
        var result = new List<EqualSplitSegment>(feasible);
        var prevEdge = startTimeSec;
        for (var i = 1; i <= feasible; i++)
        {
            var nextEdge = i < feasible
                ? Math.Round(startTimeSec + (totalDurationSec * i) / feasible, 2)
                : Math.Round(startTimeSec + totalDurationSec, 2);
            var segDur = Math.Round(Math.Max(0.01, nextEdge - prevEdge), 2);
            result.Add(new EqualSplitSegment(i, Math.Round(prevEdge, 2), segDur));
            prevEdge = nextEdge;
        }
        return result;
    }

    public sealed record OverlapAdjustedClip(
        [property: JsonPropertyName("clipId")] string ClipId,
        [property: JsonPropertyName("trackIndex")] int TrackIndex,
        [property: JsonPropertyName("originalStartTimeSec")] double OriginalStartTimeSec,
        [property: JsonPropertyName("resolvedStartTimeSec")] double ResolvedStartTimeSec,
        [property: JsonPropertyName("durationSec")] double DurationSec,
        [property: JsonPropertyName("wasShifted")] bool WasShifted
    );

    public static IReadOnlyList<OverlapAdjustedClip> ResolveSameTrackOverlaps(
        IReadOnlyList<TdoClipRecord> clips,
        double minGapSec = 0.0)
    {
        if (clips is null || clips.Count == 0)
        {
            return Array.Empty<OverlapAdjustedClip>();
        }

        var safeGap = Math.Max(0.0, minGapSec);
        var ordered = clips
            .Select((clip, originalIdx) => (clip, originalIdx))
            .OrderBy(pair => pair.clip.TrackIndex)
            .ThenBy(pair => pair.clip.StartTime)
            .ThenBy(pair => pair.originalIdx)
            .ToList();

        var resolved = new List<OverlapAdjustedClip>(ordered.Count);
        int? currentTrack = null;
        var cursor = 0.0;

        foreach (var (clip, _) in ordered)
        {
            var rawStart = Math.Max(0.0, clip.StartTime);
            var start = rawStart;
            var dur = Math.Round(Math.Max(0.01, clip.Duration), 3);
            var shifted = false;

            if (currentTrack != clip.TrackIndex)
            {
                currentTrack = clip.TrackIndex;
                var firstStart = Math.Round(start, 3);
                resolved.Add(new OverlapAdjustedClip(clip.Id, clip.TrackIndex, rawStart, firstStart, dur, false));
                cursor = firstStart + dur;
                continue;
            }

            var minStart = cursor + safeGap;
            if (start + 1e-6 < minStart)
            {
                start = minStart;
                shifted = true;
            }
            var roundedStart = Math.Round(start, 3);
            resolved.Add(new OverlapAdjustedClip(clip.Id, clip.TrackIndex, rawStart, roundedStart, dur, shifted));
            cursor = roundedStart + dur;
        }

        return resolved;
    }
}
