using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace TdoCut.DesktopHost;

public sealed record SubtitleCue(
    int Index,
    double StartTimeSec,
    double EndTimeSec,
    string PrimaryText,
    string? SecondaryText = null,
    string? Speaker = null,
    string StyleName = "Default"
);

public sealed record SubtitleValidationIssue(
    int CueIndex,
    string Code,
    string Message
);

public sealed record SubtitleSanitizeOptions(
    double MinDurationSec = 0.25,
    double MinGapSec = 0.001,
    double? MaxDurationSec = null,
    bool TrimOverlaps = true
);

public sealed record AssStyleConfig(
    string Title = "TDO CUT Bilingual Subtitles",
    int PlayResX = 1920,
    int PlayResY = 1080,
    string PrimaryFont = "Arial",
    int PrimaryFontSize = 54,
    string SecondaryFont = "Arial",
    int SecondaryFontSize = 40,
    string PrimaryColorAss = "&H00FFFFFF",
    string SecondaryColorAss = "&H0000E5FF"
);

/// <summary>
/// Serializes and parses SRT, WebVTT, and bilingual ASS subtitles with strict
/// timestamp validation and deterministic overlap sanitization.
/// </summary>
public static partial class SubtitleSerializer
{
    [GeneratedRegex(@"^(\d{2}):(\d{2}):(\d{2}),(\d{3})$")]
    private static partial Regex SrtTimestampRegex();

    [GeneratedRegex(@"^(?:(\d{2,}):)?(\d{2}):(\d{2})\.(\d{3})$")]
    private static partial Regex VttTimestampRegex();

    [GeneratedRegex(@"^(\d+):(\d{2}):(\d{2})\.(\d{2})$")]
    private static partial Regex AssTimestampRegex();

    [GeneratedRegex(@"(?<!\\)\{[^}]*\}")]
    private static partial Regex AssOverrideTagRegex();

    [GeneratedRegex(@"\n[ \t]*\n+")]
    private static partial Regex BlankLineSplitRegex();

    public static IReadOnlyList<SubtitleValidationIssue> ValidateCues(
        IReadOnlyList<SubtitleCue> cues,
        double minDurationSec = 0.05)
    {
        ArgumentNullException.ThrowIfNull(cues);
        var issues = new List<SubtitleValidationIssue>();
        var safeMinDur = Math.Max(0.001, minDurationSec);

        for (var i = 0; i < cues.Count; i++)
        {
            var cue = cues[i];
            if (!double.IsFinite(cue.StartTimeSec) || !double.IsFinite(cue.EndTimeSec))
            {
                issues.Add(new SubtitleValidationIssue(cue.Index, "NON_FINITE_TIMESTAMP", $"Cue {cue.Index} has NaN or infinite timestamp."));
                continue;
            }
            if (cue.StartTimeSec < 0.0 || cue.EndTimeSec < 0.0)
            {
                issues.Add(new SubtitleValidationIssue(cue.Index, "NEGATIVE_TIMESTAMP", $"Cue {cue.Index} has negative start or end timestamp."));
            }
            if (cue.EndTimeSec <= cue.StartTimeSec)
            {
                issues.Add(new SubtitleValidationIssue(cue.Index, "INVERTED_OR_ZERO_RANGE", $"Cue {cue.Index} end ({cue.EndTimeSec:0.###}s) must be greater than start ({cue.StartTimeSec:0.###}s)."));
            }
            else if (cue.EndTimeSec - cue.StartTimeSec < safeMinDur)
            {
                issues.Add(new SubtitleValidationIssue(cue.Index, "DURATION_TOO_SHORT", $"Cue {cue.Index} duration ({cue.EndTimeSec - cue.StartTimeSec:0.###}s) is shorter than {safeMinDur:0.###}s."));
            }

            if (string.IsNullOrWhiteSpace(cue.PrimaryText) && string.IsNullOrWhiteSpace(cue.SecondaryText))
            {
                issues.Add(new SubtitleValidationIssue(cue.Index, "EMPTY_CUE_TEXT", $"Cue {cue.Index} has no subtitle text."));
            }

            if (i > 0)
            {
                var prev = cues[i - 1];
                if (cue.StartTimeSec < prev.StartTimeSec)
                {
                    issues.Add(new SubtitleValidationIssue(cue.Index, "OUT_OF_ORDER_START", $"Cue {cue.Index} starts at {cue.StartTimeSec:0.###}s before previous cue {prev.Index} ({prev.StartTimeSec:0.###}s)."));
                }
                if (cue.StartTimeSec < prev.EndTimeSec - 1e-6)
                {
                    issues.Add(new SubtitleValidationIssue(cue.Index, "TIMELINE_OVERLAP", $"Cue {cue.Index} ({cue.StartTimeSec:0.###}s) overlaps previous cue {prev.Index} ending at {prev.EndTimeSec:0.###}s."));
                }
            }
        }

        return issues;
    }

    public static IReadOnlyList<SubtitleCue> SanitizeCues(
        IReadOnlyList<SubtitleCue> cues,
        SubtitleSanitizeOptions? options = null)
    {
        ArgumentNullException.ThrowIfNull(cues);
        var opts = options ?? new SubtitleSanitizeOptions();
        var minDur = Math.Max(0.05, opts.MinDurationSec);
        var minGap = Math.Max(0.0, opts.MinGapSec);
        var maxDur = opts.MaxDurationSec is > 0 ? opts.MaxDurationSec.Value : double.PositiveInfinity;

        var normalized = new List<(SubtitleCue Cue, int Order)>(cues.Count);
        for (var i = 0; i < cues.Count; i++)
        {
            var c = cues[i];
            if (!double.IsFinite(c.StartTimeSec) || !double.IsFinite(c.EndTimeSec))
            {
                continue;
            }
            var primary = NormalizeText(c.PrimaryText);
            var secondary = string.IsNullOrWhiteSpace(c.SecondaryText) ? null : NormalizeText(c.SecondaryText);
            if (string.IsNullOrEmpty(primary) && string.IsNullOrEmpty(secondary))
            {
                continue;
            }

            var start = Math.Max(0.0, c.StartTimeSec);
            var end = Math.Max(start + minDur, c.EndTimeSec);
            if (end - start > maxDur)
            {
                end = start + Math.Max(minDur, maxDur);
            }

            normalized.Add((c with
            {
                StartTimeSec = start,
                EndTimeSec = end,
                PrimaryText = string.IsNullOrEmpty(primary) ? secondary! : primary,
                SecondaryText = string.IsNullOrEmpty(primary) ? null : secondary
            }, i));
        }

        normalized.Sort((a, b) =>
        {
            var cmp = a.Cue.StartTimeSec.CompareTo(b.Cue.StartTimeSec);
            if (cmp != 0) return cmp;
            cmp = a.Cue.EndTimeSec.CompareTo(b.Cue.EndTimeSec);
            return cmp != 0 ? cmp : a.Order.CompareTo(b.Order);
        });

        var result = new List<SubtitleCue>(normalized.Count);
        foreach (var (cue, _) in normalized)
        {
            var current = cue;
            if (opts.TrimOverlaps && result.Count > 0)
            {
                var prev = result[^1];
                var requiredStart = prev.EndTimeSec + minGap;
                if (current.StartTimeSec < requiredStart)
                {
                    var trimmedPrevEnd = current.StartTimeSec - minGap;
                    if (trimmedPrevEnd - prev.StartTimeSec >= minDur)
                    {
                        result[^1] = prev with { EndTimeSec = Math.Round(trimmedPrevEnd, 3) };
                    }
                    else
                    {
                        var origDur = Math.Max(minDur, current.EndTimeSec - current.StartTimeSec);
                        var shiftedStart = prev.EndTimeSec + minGap;
                        current = current with
                        {
                            StartTimeSec = Math.Round(shiftedStart, 3),
                            EndTimeSec = Math.Round(shiftedStart + origDur, 3)
                        };
                    }
                }
            }

            result.Add(current with
            {
                Index = result.Count + 1,
                StartTimeSec = Math.Round(current.StartTimeSec, 3),
                EndTimeSec = Math.Round(current.EndTimeSec, 3)
            });
        }

        return result;
    }

    public static string SerializeSrt(IReadOnlyList<SubtitleCue> cues, bool sanitize = true)
    {
        var items = sanitize ? SanitizeCues(cues) : cues;
        var sb = new StringBuilder();
        for (var i = 0; i < items.Count; i++)
        {
            var cue = items[i];
            var idx = i + 1;
            sb.Append(idx.ToString(CultureInfo.InvariantCulture)).Append('\n');
            sb.Append(FormatSrtTimestamp(cue.StartTimeSec))
              .Append(" --> ")
              .Append(FormatSrtTimestamp(cue.EndTimeSec))
              .Append('\n');
            sb.Append(cue.PrimaryText).Append('\n');
            if (!string.IsNullOrWhiteSpace(cue.SecondaryText))
            {
                sb.Append(cue.SecondaryText).Append('\n');
            }
            sb.Append('\n');
        }
        return sb.ToString();
    }

    public static IReadOnlyList<SubtitleCue> ParseSrt(string content)
    {
        if (string.IsNullOrWhiteSpace(content))
        {
            return Array.Empty<SubtitleCue>();
        }

        var clean = content.TrimStart('\uFEFF').Replace("\r\n", "\n", StringComparison.Ordinal).Replace('\r', '\n');
        var blocks = BlankLineSplitRegex().Split(clean).Where(b => !string.IsNullOrWhiteSpace(b)).ToArray();
        var cues = new List<SubtitleCue>(blocks.Length);

        foreach (var rawBlock in blocks)
        {
            var lines = rawBlock.Split('\n', StringSplitOptions.RemoveEmptyEntries);
            if (lines.Length == 0) continue;

            var lineIdx = 0;
            var explicitIdx = cues.Count + 1;
            if (!lines[0].Contains("-->", StringComparison.Ordinal))
            {
                if (int.TryParse(lines[0].Trim(), NumberStyles.Integer, CultureInfo.InvariantCulture, out var parsedIdx))
                {
                    explicitIdx = parsedIdx;
                }
                lineIdx = 1;
            }

            if (lineIdx >= lines.Length || !lines[lineIdx].Contains("-->", StringComparison.Ordinal))
            {
                throw new FormatException($"Malformed SRT cue block near index {explicitIdx}: missing timestamp arrow.");
            }

            var (startSec, endSec) = ParseTimestampLine(lines[lineIdx], isVtt: false);
            var textLines = lines.Skip(lineIdx + 1).Select(l => l.TrimEnd()).ToArray();
            var primary = textLines.Length > 0 ? textLines[0] : string.Empty;
            var secondary = textLines.Length > 1 ? string.Join("\n", textLines.Skip(1)) : null;

            cues.Add(new SubtitleCue(explicitIdx, startSec, endSec, primary, secondary));
        }

        return cues;
    }

    public static string SerializeWebVtt(IReadOnlyList<SubtitleCue> cues, bool sanitize = true)
    {
        var items = sanitize ? SanitizeCues(cues) : cues;
        var sb = new StringBuilder();
        sb.Append("WEBVTT\n\n");

        for (var i = 0; i < items.Count; i++)
        {
            var cue = items[i];
            sb.Append((i + 1).ToString(CultureInfo.InvariantCulture)).Append('\n');
            sb.Append(FormatVttTimestamp(cue.StartTimeSec))
              .Append(" --> ")
              .Append(FormatVttTimestamp(cue.EndTimeSec))
              .Append('\n');
            sb.Append(cue.PrimaryText).Append('\n');
            if (!string.IsNullOrWhiteSpace(cue.SecondaryText))
            {
                sb.Append(cue.SecondaryText).Append('\n');
            }
            sb.Append('\n');
        }
        return sb.ToString();
    }

    public static IReadOnlyList<SubtitleCue> ParseWebVtt(string content)
    {
        if (string.IsNullOrWhiteSpace(content))
        {
            return Array.Empty<SubtitleCue>();
        }

        var clean = content.TrimStart('\uFEFF').Replace("\r\n", "\n", StringComparison.Ordinal).Replace('\r', '\n');
        var blocks = BlankLineSplitRegex().Split(clean).Where(b => !string.IsNullOrWhiteSpace(b)).ToArray();
        if (blocks.Length == 0 || !blocks[0].TrimStart().StartsWith("WEBVTT", StringComparison.Ordinal))
        {
            throw new FormatException("Invalid WebVTT file: missing WEBVTT header.");
        }

        var cues = new List<SubtitleCue>();
        for (var b = 1; b < blocks.Length; b++)
        {
            var trimmedBlock = blocks[b].Trim();
            if (string.IsNullOrEmpty(trimmedBlock) ||
                trimmedBlock.StartsWith("NOTE", StringComparison.Ordinal) ||
                trimmedBlock.StartsWith("STYLE", StringComparison.Ordinal) ||
                trimmedBlock.StartsWith("REGION", StringComparison.Ordinal))
            {
                continue;
            }

            var lines = trimmedBlock.Split('\n');
            var tsLineIdx = Array.FindIndex(lines, l => l.Contains("-->", StringComparison.Ordinal));
            if (tsLineIdx < 0)
            {
                continue;
            }

            var (startSec, endSec) = ParseTimestampLine(lines[tsLineIdx], isVtt: true);
            var textLines = lines.Skip(tsLineIdx + 1).Select(l => l.TrimEnd()).ToArray();
            var primary = textLines.Length > 0 ? textLines[0] : string.Empty;
            var secondary = textLines.Length > 1 ? string.Join("\n", textLines.Skip(1)) : null;

            cues.Add(new SubtitleCue(cues.Count + 1, startSec, endSec, primary, secondary));
        }

        return cues;
    }

    public static string SerializeAssBilingual(
        IReadOnlyList<SubtitleCue> cues,
        AssStyleConfig? config = null,
        bool sanitize = true)
    {
        var cfg = config ?? new AssStyleConfig();
        var items = sanitize ? SanitizeCues(cues) : cues;

        var sb = new StringBuilder();
        sb.Append("[Script Info]\n");
        sb.Append($"Title: {cfg.Title}\n");
        sb.Append("ScriptType: v4.00+\n");
        sb.Append("WrapStyle: 0\n");
        sb.Append("ScaledBorderAndShadow: yes\n");
        sb.Append(CultureInfo.InvariantCulture, $"PlayResX: {cfg.PlayResX}\n");
        sb.Append(CultureInfo.InvariantCulture, $"PlayResY: {cfg.PlayResY}\n\n");

        sb.Append("[V4+ Styles]\n");
        sb.Append("Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n");
        sb.Append(CultureInfo.InvariantCulture, $"Style: Primary,{cfg.PrimaryFont},{cfg.PrimaryFontSize},{cfg.PrimaryColorAss},&H000000FF,&H00000000,&H64000000,-1,0,0,0,100,100,0,0,1,2.5,1,2,40,40,42,1\n");
        sb.Append(CultureInfo.InvariantCulture, $"Style: Secondary,{cfg.SecondaryFont},{cfg.SecondaryFontSize},{cfg.SecondaryColorAss},&H000000FF,&H00000000,&H64000000,0,0,0,0,100,100,0,0,1,2.0,1,2,40,40,108,1\n\n");

        sb.Append("[Events]\n");
        sb.Append("Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n");

        foreach (var cue in items)
        {
            var start = FormatAssTimestamp(cue.StartTimeSec);
            var end = FormatAssTimestamp(cue.EndTimeSec);
            var speaker = SanitizeAssField(cue.Speaker ?? string.Empty);
            var primaryText = EscapeAssText(cue.PrimaryText);

            sb.Append(CultureInfo.InvariantCulture, $"Dialogue: 0,{start},{end},Primary,{speaker},0,0,0,,{primaryText}\n");
            if (!string.IsNullOrWhiteSpace(cue.SecondaryText))
            {
                var secondaryText = EscapeAssText(cue.SecondaryText);
                sb.Append(CultureInfo.InvariantCulture, $"Dialogue: 1,{start},{end},Secondary,{speaker},0,0,0,,{secondaryText}\n");
            }
        }

        return sb.ToString();
    }

    public static IReadOnlyList<SubtitleCue> ParseAss(string content)
    {
        if (string.IsNullOrWhiteSpace(content))
        {
            return Array.Empty<SubtitleCue>();
        }

        var lines = content.TrimStart('\uFEFF')
            .Replace("\r\n", "\n", StringComparison.Ordinal)
            .Replace('\r', '\n')
            .Split('\n');

        var inEvents = false;
        string[]? formatColumns = null;
        var cues = new List<SubtitleCue>();
        var pairLookup = new Dictionary<(long StartCs, long EndCs), int>();

        foreach (var rawLine in lines)
        {
            var line = rawLine.Trim();
            if (string.IsNullOrEmpty(line) || line.StartsWith(';'))
            {
                continue;
            }
            if (line.StartsWith('[') && line.EndsWith(']'))
            {
                inEvents = line.Equals("[Events]", StringComparison.OrdinalIgnoreCase);
                continue;
            }
            if (!inEvents)
            {
                continue;
            }

            if (line.StartsWith("Format:", StringComparison.OrdinalIgnoreCase))
            {
                formatColumns = line["Format:".Length..]
                    .Split(',')
                    .Select(c => c.Trim())
                    .ToArray();
                continue;
            }

            if (!line.StartsWith("Dialogue:", StringComparison.OrdinalIgnoreCase))
            {
                continue;
            }

            var cols = formatColumns ?? new[] { "Layer", "Start", "End", "Style", "Name", "MarginL", "MarginR", "MarginV", "Effect", "Text" };
            var payload = line["Dialogue:".Length..].TrimStart();
            var fields = payload.Split(',', cols.Length);
            if (fields.Length < cols.Length)
            {
                throw new FormatException($"Malformed ASS Dialogue line: '{line}'.");
            }

            var startIdx = Array.FindIndex(cols, c => c.Equals("Start", StringComparison.OrdinalIgnoreCase));
            var endIdx = Array.FindIndex(cols, c => c.Equals("End", StringComparison.OrdinalIgnoreCase));
            var styleIdx = Array.FindIndex(cols, c => c.Equals("Style", StringComparison.OrdinalIgnoreCase));
            var nameIdx = Array.FindIndex(cols, c => c.Equals("Name", StringComparison.OrdinalIgnoreCase));
            var textIdx = Array.FindIndex(cols, c => c.Equals("Text", StringComparison.OrdinalIgnoreCase));

            if (startIdx < 0 || endIdx < 0 || textIdx < 0)
            {
                throw new FormatException("ASS [Events] Format is missing Start, End, or Text column.");
            }

            var startSec = ParseAssTimestamp(fields[startIdx].Trim());
            var endSec = ParseAssTimestamp(fields[endIdx].Trim());
            var style = styleIdx >= 0 ? fields[styleIdx].Trim() : "Default";
            var speaker = nameIdx >= 0 && !string.IsNullOrWhiteSpace(fields[nameIdx]) ? fields[nameIdx].Trim() : null;
            var cleanText = UnescapeAssText(fields[textIdx]);

            var key = ((long)Math.Round(startSec * 100.0), (long)Math.Round(endSec * 100.0));
            if (style.Equals("Secondary", StringComparison.OrdinalIgnoreCase) &&
                pairLookup.TryGetValue(key, out var existingIdx))
            {
                var existing = cues[existingIdx];
                cues[existingIdx] = existing with { SecondaryText = cleanText };
            }
            else
            {
                var idx = cues.Count;
                cues.Add(new SubtitleCue(idx + 1, startSec, endSec, cleanText, null, speaker, style));
                if (!style.Equals("Secondary", StringComparison.OrdinalIgnoreCase))
                {
                    pairLookup[key] = idx;
                }
            }
        }

        return cues;
    }

    private static (double StartSec, double EndSec) ParseTimestampLine(string line, bool isVtt)
    {
        var arrowIdx = line.IndexOf("-->", StringComparison.Ordinal);
        if (arrowIdx < 0)
        {
            throw new FormatException($"Missing '-->' in timestamp line: '{line}'.");
        }

        var left = line[..arrowIdx].Trim();
        var rightRaw = line[(arrowIdx + 3)..].Trim();
        var right = rightRaw.Split([' ', '\t'], StringSplitOptions.RemoveEmptyEntries).FirstOrDefault() ?? string.Empty;

        var startSec = isVtt ? ParseVttTimestamp(left) : ParseSrtTimestamp(left);
        var endSec = isVtt ? ParseVttTimestamp(right) : ParseSrtTimestamp(right);

        if (endSec <= startSec)
        {
            throw new FormatException($"Subtitle cue end ({endSec:0.###}s) must be greater than start ({startSec:0.###}s).");
        }

        return (startSec, endSec);
    }

    public static double ParseSrtTimestamp(string ts)
    {
        var m = SrtTimestampRegex().Match(ts.Trim());
        if (!m.Success)
        {
            throw new FormatException($"Invalid SRT timestamp '{ts}'. Expected HH:MM:SS,mmm.");
        }
        return ConvertHmsMs(
            int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture),
            int.Parse(m.Groups[2].Value, CultureInfo.InvariantCulture),
            int.Parse(m.Groups[3].Value, CultureInfo.InvariantCulture),
            int.Parse(m.Groups[4].Value, CultureInfo.InvariantCulture));
    }

    public static double ParseVttTimestamp(string ts)
    {
        var m = VttTimestampRegex().Match(ts.Trim());
        if (!m.Success)
        {
            throw new FormatException($"Invalid WebVTT timestamp '{ts}'. Expected HH:MM:SS.mmm or MM:SS.mmm.");
        }
        var hh = m.Groups[1].Success ? int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture) : 0;
        return ConvertHmsMs(
            hh,
            int.Parse(m.Groups[2].Value, CultureInfo.InvariantCulture),
            int.Parse(m.Groups[3].Value, CultureInfo.InvariantCulture),
            int.Parse(m.Groups[4].Value, CultureInfo.InvariantCulture));
    }

    public static double ParseAssTimestamp(string ts)
    {
        var m = AssTimestampRegex().Match(ts.Trim());
        if (!m.Success)
        {
            throw new FormatException($"Invalid ASS timestamp '{ts}'. Expected H:MM:SS.cc.");
        }
        var hh = int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture);
        var mm = int.Parse(m.Groups[2].Value, CultureInfo.InvariantCulture);
        var ss = int.Parse(m.Groups[3].Value, CultureInfo.InvariantCulture);
        var cs = int.Parse(m.Groups[4].Value, CultureInfo.InvariantCulture);
        if (mm >= 60 || ss >= 60)
        {
            throw new FormatException($"ASS timestamp minutes/seconds out of range: '{ts}'.");
        }
        return hh * 3600.0 + mm * 60.0 + ss + cs / 100.0;
    }

    private static double ConvertHmsMs(int hh, int mm, int ss, int ms)
    {
        if (mm >= 60 || ss >= 60)
        {
            throw new FormatException($"Timestamp minutes/seconds out of range: {hh:D2}:{mm:D2}:{ss:D2}.{ms:D3}.");
        }
        return hh * 3600.0 + mm * 60.0 + ss + ms / 1000.0;
    }

    private static string FormatSrtTimestamp(double seconds)
    {
        var totalMs = Math.Max(0L, (long)Math.Round(seconds * 1000.0, MidpointRounding.AwayFromZero));
        var ms = (int)(totalMs % 1000);
        var totalSec = totalMs / 1000;
        var ss = (int)(totalSec % 60);
        var totalMin = totalSec / 60;
        var mm = (int)(totalMin % 60);
        var hh = (int)(totalMin / 60);
        return string.Create(CultureInfo.InvariantCulture, $"{hh:D2}:{mm:D2}:{ss:D2},{ms:D3}");
    }

    private static string FormatVttTimestamp(double seconds)
    {
        var totalMs = Math.Max(0L, (long)Math.Round(seconds * 1000.0, MidpointRounding.AwayFromZero));
        var ms = (int)(totalMs % 1000);
        var totalSec = totalMs / 1000;
        var ss = (int)(totalSec % 60);
        var totalMin = totalSec / 60;
        var mm = (int)(totalMin % 60);
        var hh = (int)(totalMin / 60);
        return string.Create(CultureInfo.InvariantCulture, $"{hh:D2}:{mm:D2}:{ss:D2}.{ms:D3}");
    }

    private static string FormatAssTimestamp(double seconds)
    {
        var totalCs = Math.Max(0L, (long)Math.Round(seconds * 100.0, MidpointRounding.AwayFromZero));
        var cs = (int)(totalCs % 100);
        var totalSec = totalCs / 100;
        var ss = (int)(totalSec % 60);
        var totalMin = totalSec / 60;
        var mm = (int)(totalMin % 60);
        var hh = (int)(totalMin / 60);
        return string.Create(CultureInfo.InvariantCulture, $"{hh}:{mm:D2}:{ss:D2}.{cs:D2}");
    }

    private static string NormalizeText(string? text)
    {
        return (text ?? string.Empty)
            .Replace("\r\n", "\n", StringComparison.Ordinal)
            .Replace('\r', '\n')
            .Trim();
    }

    private static string EscapeAssText(string text)
    {
        return NormalizeText(text)
            .Replace("{", "\\{", StringComparison.Ordinal)
            .Replace("}", "\\}", StringComparison.Ordinal)
            .Replace("\n", "\\N", StringComparison.Ordinal);
    }

    private static string UnescapeAssText(string raw)
    {
        var withoutTags = AssOverrideTagRegex().Replace(raw, string.Empty);
        return withoutTags
            .Replace("\\N", "\n", StringComparison.Ordinal)
            .Replace("\\n", "\n", StringComparison.Ordinal)
            .Replace("\\h", " ", StringComparison.Ordinal)
            .Replace("\\{", "{", StringComparison.Ordinal)
            .Replace("\\}", "}", StringComparison.Ordinal)
            .Trim();
    }

    private static string SanitizeAssField(string raw)
    {
        return raw.Replace(',', ';').Replace('\n', ' ').Replace('\r', ' ').Trim();
    }
}
