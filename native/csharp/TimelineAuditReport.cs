using System.Globalization;
using System.IO;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace TdoCut.DesktopHost;

[JsonConverter(typeof(JsonStringEnumConverter))]
public enum TimelineAuditSeverity
{
    Info,
    Warning,
    Error
}

public sealed record TimelineAuditFinding(
    [property: JsonPropertyName("code")] string Code,
    [property: JsonPropertyName("severity")] TimelineAuditSeverity Severity,
    [property: JsonPropertyName("trackIndex")] int TrackIndex,
    [property: JsonPropertyName("clipId")] string ClipId,
    [property: JsonPropertyName("startTimeSec")] double? StartTimeSec,
    [property: JsonPropertyName("endTimeSec")] double? EndTimeSec,
    [property: JsonPropertyName("message")] string Message
);

public sealed record TimelineAuditOptions(
    double GapToleranceSec = 0.02,
    double OverlapToleranceSec = 1e-4,
    int LowDialogVolumeThreshold = 15,
    bool IncludeSecondaryTrackOverlaps = true
);

public sealed record TimelineAuditSummary(
    [property: JsonPropertyName("projectId")] string ProjectId,
    [property: JsonPropertyName("projectName")] string ProjectName,
    [property: JsonPropertyName("status")] string Status,
    [property: JsonPropertyName("totalDurationSec")] double TotalDurationSec,
    [property: JsonPropertyName("track0ClipCount")] int Track0ClipCount,
    [property: JsonPropertyName("track0CoveredDurationSec")] double Track0CoveredDurationSec,
    [property: JsonPropertyName("track0GapCount")] int Track0GapCount,
    [property: JsonPropertyName("track0GapTotalSec")] double Track0GapTotalSec,
    [property: JsonPropertyName("track0OverlapCount")] int Track0OverlapCount,
    [property: JsonPropertyName("outOfRangeTrimCount")] int OutOfRangeTrimCount,
    [property: JsonPropertyName("mutedPrimaryDialogCount")] int MutedPrimaryDialogCount,
    [property: JsonPropertyName("errorCount")] int ErrorCount,
    [property: JsonPropertyName("warningCount")] int WarningCount,
    [property: JsonPropertyName("infoCount")] int InfoCount,
    [property: JsonPropertyName("findings")] IReadOnlyList<TimelineAuditFinding> Findings
);

/// <summary>
/// Audits project timelines for Track 0 gaps and overlaps, out-of-range source trims,
/// and muted primary dialog clips, producing a structured JSON audit summary.
/// </summary>
public static class TimelineAuditReport
{
    private static readonly JsonSerializerOptions CompactJsonOpts = new()
    {
        WriteIndented = false
    };

    private static readonly JsonSerializerOptions PrettyJsonOpts = new()
    {
        WriteIndented = true
    };

    private static readonly HashSet<string> SilentVisualExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tiff"
    };

    public static TimelineAuditSummary AuditJson(
        string projectJson,
        IReadOnlyDictionary<string, double>? sourceMediaDurationsSec = null,
        TimelineAuditOptions? options = null)
    {
        var (doc, validation) = HybridProjectValidator.ValidateJson(projectJson);
        if (doc is null || doc.Clips is null || doc.Clips.Any(c => c is null))
        {
            var findings = validation.Errors
                .Select(err => new TimelineAuditFinding(
                    Code: "PROJECT_JSON_INVALID",
                    Severity: TimelineAuditSeverity.Error,
                    TrackIndex: -1,
                    ClipId: string.Empty,
                    StartTimeSec: null,
                    EndTimeSec: null,
                    Message: err))
                .ToList();

            return new TimelineAuditSummary(
                ProjectId: string.Empty,
                ProjectName: string.Empty,
                Status: "fail",
                TotalDurationSec: 0.0,
                Track0ClipCount: 0,
                Track0CoveredDurationSec: 0.0,
                Track0GapCount: 0,
                Track0GapTotalSec: 0.0,
                Track0OverlapCount: 0,
                OutOfRangeTrimCount: 0,
                MutedPrimaryDialogCount: 0,
                ErrorCount: findings.Count,
                WarningCount: 0,
                InfoCount: 0,
                Findings: findings
            );
        }

        return Audit(doc, sourceMediaDurationsSec, options);
    }

    public static TimelineAuditSummary Audit(
        TdoProjectDocument doc,
        IReadOnlyDictionary<string, double>? sourceMediaDurationsSec = null,
        TimelineAuditOptions? options = null)
    {
        ArgumentNullException.ThrowIfNull(doc);
        var opts = options ?? new TimelineAuditOptions();
        var gapTol = double.IsFinite(opts.GapToleranceSec) ? Math.Max(0.0, opts.GapToleranceSec) : 0.0;
        var overlapTol = double.IsFinite(opts.OverlapToleranceSec) ? Math.Max(0.0, opts.OverlapToleranceSec) : 0.0;

        var findings = new List<TimelineAuditFinding>();
        var track0GapCount = 0;
        var track0GapTotal = 0.0;
        var track0OverlapCount = 0;
        var outOfRangeTrimCount = 0;
        var mutedPrimaryDialogCount = 0;

        var safeClips = (doc.Clips ?? new List<TdoClipRecord>())
            .Where(c => c is not null)
            .ToList();

        // 1. Out-of-range trims & primary dialog checks per clip
        foreach (var clip in safeClips.OrderBy(c => c.TrackIndex).ThenBy(c => c.StartTime).ThenBy(c => c.Id, StringComparer.Ordinal))
        {
            if (!double.IsFinite(clip.StartTime) || !double.IsFinite(clip.Duration))
            {
                outOfRangeTrimCount++;
                findings.Add(new TimelineAuditFinding(
                    Code: "NON_FINITE_TIMING",
                    Severity: TimelineAuditSeverity.Error,
                    TrackIndex: clip.TrackIndex,
                    ClipId: clip.Id ?? string.Empty,
                    StartTimeSec: null,
                    EndTimeSec: null,
                    Message: FormattableString.Invariant($"Clip '{clip.Id}' has non-finite startTime or duration.")
                ));
                continue;
            }
            var safeId = clip.Id ?? string.Empty;
            var clipEnd = clip.StartTime + Math.Max(0.0, clip.Duration);

            if (clip.StartTime < 0.0)
            {
                outOfRangeTrimCount++;
                findings.Add(new TimelineAuditFinding(
                    Code: "OUT_OF_RANGE_START",
                    Severity: TimelineAuditSeverity.Error,
                    TrackIndex: clip.TrackIndex,
                    ClipId: safeId,
                    StartTimeSec: clip.StartTime,
                    EndTimeSec: clipEnd,
                    Message: FormattableString.Invariant($"Clip '{safeId}' starts at negative timeline position {clip.StartTime:0.###}s.")
                ));
            }

            if (clip.Duration <= 0.0)
            {
                outOfRangeTrimCount++;
                findings.Add(new TimelineAuditFinding(
                    Code: "OUT_OF_RANGE_DURATION",
                    Severity: TimelineAuditSeverity.Error,
                    TrackIndex: clip.TrackIndex,
                    ClipId: safeId,
                    StartTimeSec: clip.StartTime,
                    EndTimeSec: clipEnd,
                    Message: FormattableString.Invariant($"Clip '{safeId}' has non-positive duration {clip.Duration:0.###}s.")
                ));
            }

            if (!double.IsFinite(clip.SourceIn) || clip.SourceIn < 0.0)
            {
                outOfRangeTrimCount++;
                findings.Add(new TimelineAuditFinding(
                    Code: "OUT_OF_RANGE_SOURCE_IN",
                    Severity: TimelineAuditSeverity.Error,
                    TrackIndex: clip.TrackIndex,
                    ClipId: safeId,
                    StartTimeSec: clip.StartTime,
                    EndTimeSec: clipEnd,
                    Message: FormattableString.Invariant($"Clip '{safeId}' has invalid sourceIn trim {clip.SourceIn:0.###}s.")
                ));
            }

            if (clip.Speed <= 0.0 || !double.IsFinite(clip.Speed))
            {
                outOfRangeTrimCount++;
                findings.Add(new TimelineAuditFinding(
                    Code: "INVALID_CLIP_SPEED",
                    Severity: TimelineAuditSeverity.Error,
                    TrackIndex: clip.TrackIndex,
                    ClipId: safeId,
                    StartTimeSec: clip.StartTime,
                    EndTimeSec: clipEnd,
                    Message: FormattableString.Invariant($"Clip '{safeId}' has invalid playback speed {clip.Speed:0.###}.")
                ));
            }
            else if (sourceMediaDurationsSec is not null &&
                     double.IsFinite(clip.SourceIn) &&
                     TryResolveSourceDuration(clip, sourceMediaDurationsSec, out var sourceDuration) &&
                     double.IsFinite(sourceDuration) &&
                     clip.Duration > 0.0)
            {
                var sourceOut = clip.SourceIn + clip.Duration * clip.Speed;
                if (clip.SourceIn >= sourceDuration || sourceOut > sourceDuration + 1e-3)
                {
                    outOfRangeTrimCount++;
                    findings.Add(new TimelineAuditFinding(
                        Code: "OUT_OF_RANGE_SOURCE_TRIM",
                        Severity: TimelineAuditSeverity.Error,
                        TrackIndex: clip.TrackIndex,
                        ClipId: safeId,
                        StartTimeSec: clip.StartTime,
                        EndTimeSec: clipEnd,
                        Message: FormattableString.Invariant(
                            $"Clip '{safeId}' trim [{clip.SourceIn:0.###}s..{sourceOut:0.###}s] exceeds source media duration {sourceDuration:0.###}s.")
                    ));
                }
            }

            if (clip.TrackIndex == 0 && !IsSilentVisualOnly(clip.FilePath))
            {
                if (clip.Volume <= 0)
                {
                    mutedPrimaryDialogCount++;
                    findings.Add(new TimelineAuditFinding(
                        Code: "MUTED_PRIMARY_DIALOG",
                        Severity: TimelineAuditSeverity.Warning,
                        TrackIndex: 0,
                        ClipId: safeId,
                        StartTimeSec: clip.StartTime,
                        EndTimeSec: clipEnd,
                        Message: $"Track 0 primary dialog clip '{safeId}' is muted (volume={clip.Volume}%)."
                    ));
                }
                else if (clip.Volume < opts.LowDialogVolumeThreshold)
                {
                    findings.Add(new TimelineAuditFinding(
                        Code: "LOW_PRIMARY_DIALOG_VOLUME",
                        Severity: TimelineAuditSeverity.Warning,
                        TrackIndex: 0,
                        ClipId: safeId,
                        StartTimeSec: clip.StartTime,
                        EndTimeSec: clipEnd,
                        Message: $"Track 0 primary dialog clip '{safeId}' has very low volume ({clip.Volume}% < {opts.LowDialogVolumeThreshold}%)."
                    ));
                }
            }
        }

        // 2. Track 0 gaps & overlaps
        var track0 = safeClips
            .Where(c => c.TrackIndex == 0 && double.IsFinite(c.StartTime) && double.IsFinite(c.Duration))
            .OrderBy(c => c.StartTime)
            .ThenBy(c => c.Id, StringComparer.Ordinal)
            .ToList();

        double cursor = 0.0;
        double track0Covered = 0.0;
        for (var i = 0; i < track0.Count; i++)
        {
            var cur = track0[i];
            var curStart = Math.Max(0.0, cur.StartTime);
            var curDur = Math.Max(0.0, cur.Duration);
            var curEnd = curStart + curDur;

            if (curStart - cursor > gapTol)
            {
                var gap = curStart - cursor;
                track0GapCount++;
                track0GapTotal += gap;
                findings.Add(new TimelineAuditFinding(
                    Code: i == 0 ? "TRACK0_LEADING_GAP" : "TRACK0_GAP",
                    Severity: TimelineAuditSeverity.Warning,
                    TrackIndex: 0,
                    ClipId: cur.Id,
                    StartTimeSec: Math.Round(cursor, 4),
                    EndTimeSec: Math.Round(curStart, 4),
                    Message: FormattableString.Invariant(
                        $"Track 0 has a {gap:0.###}s gap from {cursor:0.###}s to {curStart:0.###}s before clip '{cur.Id}'.")
                ));
            }

            if (i > 0 && cursor - curStart > overlapTol)
            {
                var overlap = cursor - curStart;
                track0OverlapCount++;
                findings.Add(new TimelineAuditFinding(
                    Code: "TRACK0_OVERLAP",
                    Severity: TimelineAuditSeverity.Error,
                    TrackIndex: 0,
                    ClipId: cur.Id,
                    StartTimeSec: Math.Round(curStart, 4),
                    EndTimeSec: Math.Round(cursor, 4),
                    Message: FormattableString.Invariant(
                        $"Track 0 clip '{cur.Id}' overlaps preceding timeline range by {overlap:0.###}s at {curStart:0.###}s.")
                ));
            }

            var nonOverlappingStart = Math.Max(cursor, curStart);
            if (curEnd > nonOverlappingStart)
            {
                track0Covered += curEnd - nonOverlappingStart;
            }
            cursor = Math.Max(cursor, curEnd);
        }

        // 3. Optional secondary track overlap checks
        if (opts.IncludeSecondaryTrackOverlaps)
        {
            foreach (var group in safeClips.Where(c => c.TrackIndex > 0 && double.IsFinite(c.StartTime) && double.IsFinite(c.Duration)).GroupBy(c => c.TrackIndex).OrderBy(g => g.Key))
            {
                var ordered = group
                    .OrderBy(c => c.StartTime)
                    .ThenBy(c => c.Id, StringComparer.Ordinal)
                    .ToList();
                var trackCursor = 0.0;
                for (var idx = 0; idx < ordered.Count; idx++)
                {
                    var cur = ordered[idx];
                    var curStart = Math.Max(0.0, cur.StartTime);
                    if (idx > 0 && curStart < trackCursor - overlapTol)
                    {
                        var overlap = trackCursor - curStart;
                        findings.Add(new TimelineAuditFinding(
                            Code: "SECONDARY_TRACK_OVERLAP",
                            Severity: TimelineAuditSeverity.Warning,
                            TrackIndex: group.Key,
                            ClipId: cur.Id,
                            StartTimeSec: Math.Round(curStart, 4),
                            EndTimeSec: Math.Round(trackCursor, 4),
                            Message: FormattableString.Invariant(
                                $"Track {group.Key} clip '{cur.Id}' overlaps preceding clip by {overlap:0.###}s.")
                        ));
                    }
                    trackCursor = Math.Max(trackCursor, curStart + Math.Max(0.0, cur.Duration));
                }
            }
        }

        var finiteClips = safeClips.Where(c => double.IsFinite(c.StartTime) && double.IsFinite(c.Duration)).ToList();
        var totalDuration = finiteClips.Count == 0
            ? 0.0
            : Math.Round(finiteClips.Max(c => Math.Max(0.0, c.StartTime) + Math.Max(0.0, c.Duration)), 4);

        var errCount = findings.Count(f => f.Severity == TimelineAuditSeverity.Error);
        var warnCount = findings.Count(f => f.Severity == TimelineAuditSeverity.Warning);
        var infoCount = findings.Count(f => f.Severity == TimelineAuditSeverity.Info);

        var status = errCount > 0 ? "fail" : (warnCount > 0 ? "warn" : "pass");

        return new TimelineAuditSummary(
            ProjectId: doc.Id,
            ProjectName: doc.Name,
            Status: status,
            TotalDurationSec: totalDuration,
            Track0ClipCount: track0.Count,
            Track0CoveredDurationSec: Math.Round(track0Covered, 4),
            Track0GapCount: track0GapCount,
            Track0GapTotalSec: Math.Round(track0GapTotal, 4),
            Track0OverlapCount: track0OverlapCount,
            OutOfRangeTrimCount: outOfRangeTrimCount,
            MutedPrimaryDialogCount: mutedPrimaryDialogCount,
            ErrorCount: errCount,
            WarningCount: warnCount,
            InfoCount: infoCount,
            Findings: findings
        );
    }

    public static string SerializeSummaryJson(TimelineAuditSummary summary, bool indented = true)
    {
        ArgumentNullException.ThrowIfNull(summary);
        return JsonSerializer.Serialize(summary, indented ? PrettyJsonOpts : CompactJsonOpts);
    }

    private static bool TryResolveSourceDuration(
        TdoClipRecord clip,
        IReadOnlyDictionary<string, double> map,
        out double duration)
    {
        if (!string.IsNullOrWhiteSpace(clip.FilePath) && map.TryGetValue(clip.FilePath, out duration))
        {
            return true;
        }
        if (!string.IsNullOrWhiteSpace(clip.Id) && map.TryGetValue(clip.Id, out duration))
        {
            return true;
        }
        duration = 0.0;
        return false;
    }

    private static bool IsSilentVisualOnly(string? filePath)
    {
        if (string.IsNullOrWhiteSpace(filePath)) return false;
        var ext = Path.GetExtension(filePath);
        return !string.IsNullOrEmpty(ext) && SilentVisualExtensions.Contains(ext);
    }
}
