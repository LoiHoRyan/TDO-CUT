using System.Globalization;

namespace TdoCut.DesktopHost;

public enum TimecodeRoundingMode
{
    Nearest,
    Floor,
    Ceiling
}

public enum TimecodeDurationStyle
{
    ClockWithMs,
    ClockShort,
    CompactHuman,
    Smpte
}

public sealed record TimecodeRate(
    double ExactFps,
    int NominalFps,
    bool IsDropFrame)
{
    public static TimecodeRate Fps23976 { get; } = new(24000.0 / 1001.0, 24, false);
    public static TimecodeRate Fps24 { get; } = new(24.0, 24, false);
    public static TimecodeRate Fps25 { get; } = new(25.0, 25, false);
    public static TimecodeRate Fps2997Drop { get; } = new(30000.0 / 1001.0, 30, true);
    public static TimecodeRate Fps2997NonDrop { get; } = new(30000.0 / 1001.0, 30, false);
    public static TimecodeRate Fps30 { get; } = new(30.0, 30, false);
    public static TimecodeRate Fps50 { get; } = new(50.0, 50, false);
    public static TimecodeRate Fps5994Drop { get; } = new(60000.0 / 1001.0, 60, true);
    public static TimecodeRate Fps5994NonDrop { get; } = new(60000.0 / 1001.0, 60, false);
    public static TimecodeRate Fps60 { get; } = new(60.0, 60, false);

    public static TimecodeRate FromFps(double fps, bool dropFrame = false)
    {
        if (!double.IsFinite(fps) || fps <= 0.0)
        {
            throw new ArgumentOutOfRangeException(nameof(fps), "FPS must be a positive finite number.");
        }

        if (Math.Abs(fps - (30000.0 / 1001.0)) < 0.01)
        {
            return dropFrame ? Fps2997Drop : Fps2997NonDrop;
        }
        if (Math.Abs(fps - (60000.0 / 1001.0)) < 0.01)
        {
            return dropFrame ? Fps5994Drop : Fps5994NonDrop;
        }
        if (Math.Abs(fps - (24000.0 / 1001.0)) < 0.01)
        {
            if (dropFrame)
            {
                throw new ArgumentException("Drop-frame timecode is only defined for 29.97 and 59.94 fps.", nameof(dropFrame));
            }
            return Fps23976;
        }

        var nominal = (int)Math.Clamp(Math.Round(fps, MidpointRounding.AwayFromZero), 1.0, 240.0);
        if (dropFrame && nominal is not (30 or 60))
        {
            throw new ArgumentException("Drop-frame timecode requires nominal 30 or 60 fps.", nameof(dropFrame));
        }

        return new TimecodeRate(fps, nominal, dropFrame);
    }
}

public readonly record struct SmpteTimecode(
    int Hours,
    int Minutes,
    int Seconds,
    int Frames,
    bool IsDropFrame,
    int NominalFps)
{
    public override string ToString()
    {
        var sep = IsDropFrame ? ';' : ':';
        return string.Create(
            CultureInfo.InvariantCulture,
            $"{Hours:D2}:{Minutes:D2}:{Seconds:D2}{sep}{Frames:D2}");
    }
}

/// <summary>
/// SMPTE ST 12-1 non-drop and 29.97 / 59.94 drop-frame timecode calculator,
/// frame-grid rounder, and duration formatter.
/// </summary>
public static class TimecodeCalculator
{
    public static long RoundSecondsToFrames(
        double seconds,
        TimecodeRate rate,
        TimecodeRoundingMode rounding = TimecodeRoundingMode.Nearest)
    {
        ArgumentNullException.ThrowIfNull(rate);
        if (!double.IsFinite(seconds))
        {
            throw new ArgumentOutOfRangeException(nameof(seconds), "Seconds must be finite.");
        }
        if (seconds <= 0.0)
        {
            return 0;
        }

        var rawFrames = seconds * rate.ExactFps;
        const double epsilon = 1e-9;

        return rounding switch
        {
            TimecodeRoundingMode.Floor => (long)Math.Floor(rawFrames + epsilon),
            TimecodeRoundingMode.Ceiling => (long)Math.Ceiling(rawFrames - epsilon),
            _ => (long)Math.Round(rawFrames, MidpointRounding.AwayFromZero)
        };
    }

    public static double SnapSecondsToFrameGrid(
        double seconds,
        TimecodeRate rate,
        TimecodeRoundingMode rounding = TimecodeRoundingMode.Nearest)
    {
        var frames = RoundSecondsToFrames(seconds, rate, rounding);
        return frames / rate.ExactFps;
    }

    public static SmpteTimecode FramesToTimecode(long totalFrames, TimecodeRate rate)
    {
        ArgumentNullException.ThrowIfNull(rate);
        if (totalFrames < 0)
        {
            totalFrames = 0;
        }

        var nominal = Math.Max(1, rate.NominalFps);
        if (!rate.IsDropFrame)
        {
            var ff = (int)(totalFrames % nominal);
            var totalSecs = totalFrames / nominal;
            var ss = (int)(totalSecs % 60);
            var totalMins = totalSecs / 60;
            var mm = (int)(totalMins % 60);
            var hh = (int)(totalMins / 60);
            return new SmpteTimecode(hh, mm, ss, ff, false, nominal);
        }

        if (nominal is not (30 or 60))
        {
            throw new ArgumentException("Drop-frame timecode requires nominal 30 or 60 fps.", nameof(rate));
        }

        var dropFrames = nominal == 60 ? 4L : 2L;
        var framesPerMinute = nominal * 60L - dropFrames;
        var framesPer10Minutes = nominal * 600L - dropFrames * 9L;

        var d = totalFrames / framesPer10Minutes;
        var m = totalFrames % framesPer10Minutes;

        long adjustedFrames;
        if (m >= dropFrames)
        {
            adjustedFrames = totalFrames + dropFrames * 9L * d + dropFrames * ((m - dropFrames) / framesPerMinute);
        }
        else
        {
            adjustedFrames = totalFrames + dropFrames * 9L * d;
        }

        var dfF = (int)(adjustedFrames % nominal);
        var dfSecs = adjustedFrames / nominal;
        var dfS = (int)(dfSecs % 60);
        var dfMins = dfSecs / 60;
        var dfM = (int)(dfMins % 60);
        var dfH = (int)(dfMins / 60);
        return new SmpteTimecode(dfH, dfM, dfS, dfF, true, nominal);
    }

    public static long TimecodeToFrames(SmpteTimecode tc)
    {
        if (tc.Hours < 0 || tc.Minutes is < 0 or >= 60 || tc.Seconds is < 0 or >= 60 ||
            tc.NominalFps <= 0 || tc.Frames < 0 || tc.Frames >= tc.NominalFps)
        {
            throw new FormatException($"Timecode components out of range: '{tc}'.");
        }

        if (tc.IsDropFrame)
        {
            if (tc.NominalFps is not (30 or 60))
            {
                throw new FormatException("Drop-frame timecode requires nominal 30 or 60 fps.");
            }
            var dropCount = tc.NominalFps == 60 ? 4 : 2;
            if (tc.Seconds == 0 && tc.Minutes % 10 != 0 && tc.Frames < dropCount)
            {
                throw new FormatException($"Invalid drop-frame timecode '{tc}': frame {tc.Frames} is dropped at minute {tc.Minutes}.");
            }
        }

        var totalMinutes = tc.Hours * 60L + tc.Minutes;
        var rawFrames = (tc.Hours * 3600L + tc.Minutes * 60L + tc.Seconds) * tc.NominalFps + tc.Frames;

        if (!tc.IsDropFrame)
        {
            return rawFrames;
        }

        var dropPerMinute = tc.NominalFps == 60 ? 4L : 2L;
        var dropped = dropPerMinute * (totalMinutes - totalMinutes / 10L);
        return rawFrames - dropped;
    }

    public static string SecondsToTimecodeString(
        double seconds,
        TimecodeRate rate,
        TimecodeRoundingMode rounding = TimecodeRoundingMode.Nearest)
    {
        var frames = RoundSecondsToFrames(seconds, rate, rounding);
        return FramesToTimecode(frames, rate).ToString();
    }

    public static bool TryParseTimecode(
        string? text,
        TimecodeRate? rateHint,
        out SmpteTimecode timecode,
        out string? error)
    {
        timecode = default;
        error = null;

        if (string.IsNullOrWhiteSpace(text))
        {
            error = "Timecode string is empty.";
            return false;
        }

        var trimmed = text.Trim();
        var hasSemicolon = trimmed.Contains(';', StringComparison.Ordinal);
        var parts = trimmed.Split(':', ';');
        if (parts.Length != 4)
        {
            error = $"Expected 4 timecode fields (HH:MM:SS:FF or HH:MM:SS;FF), got '{trimmed}'.";
            return false;
        }

        if (!int.TryParse(parts[0], NumberStyles.None, CultureInfo.InvariantCulture, out var hh) ||
            !int.TryParse(parts[1], NumberStyles.None, CultureInfo.InvariantCulture, out var mm) ||
            !int.TryParse(parts[2], NumberStyles.None, CultureInfo.InvariantCulture, out var ss) ||
            !int.TryParse(parts[3], NumberStyles.None, CultureInfo.InvariantCulture, out var ff))
        {
            error = $"Timecode contains non-numeric fields: '{trimmed}'.";
            return false;
        }

        var nominalFps = rateHint?.NominalFps ?? 30;
        var isDropFrame = hasSemicolon || (rateHint?.IsDropFrame ?? false);
        var candidate = new SmpteTimecode(hh, mm, ss, ff, isDropFrame, nominalFps);

        try
        {
            _ = TimecodeToFrames(candidate);
            timecode = candidate;
            return true;
        }
        catch (FormatException ex)
        {
            error = ex.Message;
            return false;
        }
    }

    public static double ParseTimecodeToSeconds(string text, TimecodeRate rate)
    {
        ArgumentNullException.ThrowIfNull(rate);
        if (!TryParseTimecode(text, rate, out var tc, out var error))
        {
            throw new FormatException(error ?? "Invalid SMPTE timecode.");
        }

        var frames = TimecodeToFrames(tc);
        return frames / rate.ExactFps;
    }

    public static string FormatDuration(
        double seconds,
        TimecodeDurationStyle style = TimecodeDurationStyle.ClockWithMs,
        TimecodeRate? smpteRate = null)
    {
        if (!double.IsFinite(seconds) || seconds < 0.0)
        {
            seconds = 0.0;
        }

        if (style == TimecodeDurationStyle.Smpte)
        {
            return SecondsToTimecodeString(seconds, smpteRate ?? TimecodeRate.Fps30);
        }

        var totalMs = (long)Math.Round(seconds * 1000.0, MidpointRounding.AwayFromZero);
        var ms = (int)(totalMs % 1000);
        var totalSec = totalMs / 1000;
        var ss = (int)(totalSec % 60);
        var totalMin = totalSec / 60;
        var mm = (int)(totalMin % 60);
        var hh = (int)(totalMin / 60);

        return style switch
        {
            TimecodeDurationStyle.ClockWithMs =>
                string.Create(CultureInfo.InvariantCulture, $"{hh:D2}:{mm:D2}:{ss:D2}.{ms:D3}"),
            TimecodeDurationStyle.ClockShort => hh > 0
                ? string.Create(CultureInfo.InvariantCulture, $"{hh:D2}:{mm:D2}:{ss:D2}")
                : string.Create(CultureInfo.InvariantCulture, $"{mm:D2}:{ss:D2}"),
            TimecodeDurationStyle.CompactHuman => FormatCompactHuman(seconds),
            _ => string.Create(CultureInfo.InvariantCulture, $"{hh:D2}:{mm:D2}:{ss:D2}.{ms:D3}")
        };
    }

    private static string FormatCompactHuman(double totalSeconds)
    {
        var totalTenths = (long)Math.Round(Math.Max(0.0, totalSeconds) * 10.0, MidpointRounding.AwayFromZero);
        var tenths = totalTenths % 10;
        var totalWholeSec = totalTenths / 10;
        var ss = totalWholeSec % 60;
        var totalMin = totalWholeSec / 60;
        var mm = totalMin % 60;
        var hh = totalMin / 60;
        if (hh > 0)
        {
            return string.Create(CultureInfo.InvariantCulture, $"{hh}h {mm:D2}m {ss:D2}.{tenths}s");
        }
        if (mm > 0)
        {
            return string.Create(CultureInfo.InvariantCulture, $"{mm}m {ss:D2}.{tenths}s");
        }
        return string.Create(CultureInfo.InvariantCulture, $"{ss}.{tenths}s");
    }
}
