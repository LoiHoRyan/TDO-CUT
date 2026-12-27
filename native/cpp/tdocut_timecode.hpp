#ifndef TDOCUT_TIMECODE_HPP
#define TDOCUT_TIMECODE_HPP

#include <algorithm>
#include <charconv>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <optional>
#include <string>
#include <string_view>
#include <vector>

namespace tdocut::timecode {

enum class TimecodeRate {
    Fps24,
    Fps25,
    Fps29_97_DF,
    Fps30,
    Fps50,
    Fps60
};

struct FrameRateSpec {
    std::int64_t num = 30;
    std::int64_t den = 1;
    int nominal_fps = 30;
    bool drop_frame = false;

    [[nodiscard]] constexpr double exact_fps() const noexcept {
        return static_cast<double>(num) / static_cast<double>(den);
    }
};

[[nodiscard]] constexpr FrameRateSpec get_rate_spec(TimecodeRate rate) noexcept {
    switch (rate) {
        case TimecodeRate::Fps24:
            return FrameRateSpec{24, 1, 24, false};
        case TimecodeRate::Fps25:
            return FrameRateSpec{25, 1, 25, false};
        case TimecodeRate::Fps29_97_DF:
            return FrameRateSpec{30000, 1001, 30, true};
        case TimecodeRate::Fps30:
            return FrameRateSpec{30, 1, 30, false};
        case TimecodeRate::Fps50:
            return FrameRateSpec{50, 1, 50, false};
        case TimecodeRate::Fps60:
            return FrameRateSpec{60, 1, 60, false};
    }
    return FrameRateSpec{30, 1, 30, false};
}

struct SmpteTimecode {
    int hours = 0;
    int minutes = 0;
    int seconds = 0;
    int frames = 0;
    bool drop_frame = false;
    bool negative = false;
};

[[nodiscard]] inline SmpteTimecode frame_to_smpte(
    std::int64_t frame_index,
    TimecodeRate rate) noexcept {
    const FrameRateSpec spec = get_rate_spec(rate);
    SmpteTimecode tc{};
    tc.drop_frame = spec.drop_frame;
    tc.negative = frame_index < 0;

    std::int64_t abs_frame = tc.negative ? -frame_index : frame_index;
    const std::int64_t nom = static_cast<std::int64_t>(spec.nominal_fps);

    if (spec.drop_frame) {
        // SMPTE ST 12-1 29.97 drop-frame: drop 2 frame numbers every minute except every 10th minute.
        constexpr std::int64_t kFramesPer10Min = 17982;
        constexpr std::int64_t kFramesPerMin = 1798;
        const std::int64_t d = abs_frame / kFramesPer10Min;
        const std::int64_t m = abs_frame % kFramesPer10Min;
        std::int64_t adj = abs_frame + 18 * d;
        if (m >= 2) {
            adj += 2 * ((m - 2) / kFramesPerMin);
        }
        abs_frame = adj;
    }

    tc.frames = static_cast<int>(abs_frame % nom);
    const std::int64_t total_seconds = abs_frame / nom;
    tc.seconds = static_cast<int>(total_seconds % 60);
    const std::int64_t total_minutes = total_seconds / 60;
    tc.minutes = static_cast<int>(total_minutes % 60);
    tc.hours = static_cast<int>(total_minutes / 60);
    return tc;
}

[[nodiscard]] inline std::optional<std::int64_t> smpte_to_frame(
    const SmpteTimecode& tc,
    TimecodeRate rate) noexcept {
    const FrameRateSpec spec = get_rate_spec(rate);
    if (tc.hours < 0 || tc.minutes < 0 || tc.minutes >= 60 ||
        tc.seconds < 0 || tc.seconds >= 60 ||
        tc.frames < 0 || tc.frames >= spec.nominal_fps) {
        return std::nullopt;
    }

    const std::int64_t total_minutes =
        static_cast<std::int64_t>(tc.hours) * 60 + static_cast<std::int64_t>(tc.minutes);
    const std::int64_t total_seconds = total_minutes * 60 + static_cast<std::int64_t>(tc.seconds);
    std::int64_t frame_num =
        total_seconds * static_cast<std::int64_t>(spec.nominal_fps) +
        static_cast<std::int64_t>(tc.frames);

    if (spec.drop_frame) {
        if (tc.seconds == 0 && (tc.minutes % 10) != 0 && tc.frames < 2) {
            return std::nullopt;
        }
        const std::int64_t dropped = 2 * (total_minutes - (total_minutes / 10));
        frame_num -= dropped;
    }

    return tc.negative ? -frame_num : frame_num;
}

[[nodiscard]] inline std::string format_smpte(const SmpteTimecode& tc) {
    char buf[48]{};
    const char sep = tc.drop_frame ? ';' : ':';
    const char* sign = tc.negative ? "-" : "";
    const int n = std::snprintf(
        buf,
        sizeof(buf),
        "%s%02d:%02d:%02d%c%02d",
        sign,
        std::max(0, tc.hours),
        std::clamp(tc.minutes, 0, 59),
        std::clamp(tc.seconds, 0, 59),
        sep,
        std::max(0, tc.frames));
    if (n <= 0) {
        return "00:00:00:00";
    }
    return std::string(buf, static_cast<std::size_t>(n));
}

[[nodiscard]] inline std::string format_timecode(
    std::int64_t frame_index,
    TimecodeRate rate) {
    return format_smpte(frame_to_smpte(frame_index, rate));
}

[[nodiscard]] inline std::optional<SmpteTimecode> parse_timecode(
    std::string_view text,
    TimecodeRate rate) noexcept {
    while (!text.empty() && (text.front() == ' ' || text.front() == '\t')) {
        text.remove_prefix(1);
    }
    while (!text.empty() && (text.back() == ' ' || text.back() == '\t')) {
        text.remove_suffix(1);
    }
    if (text.empty()) {
        return std::nullopt;
    }

    bool negative = false;
    if (text.front() == '-') {
        negative = true;
        text.remove_prefix(1);
    }

    int parts[4]{};
    std::size_t pos = 0;
    for (int i = 0; i < 4; ++i) {
        if (pos >= text.size()) {
            return std::nullopt;
        }
        std::size_t end = pos;
        while (end < text.size() && text[end] >= '0' && text[end] <= '9') {
            ++end;
        }
        if (end == pos) {
            return std::nullopt;
        }
        int val = 0;
        const auto res = std::from_chars(text.data() + pos, text.data() + end, val);
        if (res.ec != std::errc() || res.ptr != text.data() + end) {
            return std::nullopt;
        }
        parts[i] = val;
        if (i < 3) {
            if (end >= text.size()) {
                return std::nullopt;
            }
            const char sep = text[end];
            if (i < 2) {
                if (sep != ':') {
                    return std::nullopt;
                }
            } else {
                if (sep != ':' && sep != ';') {
                    return std::nullopt;
                }
            }
            pos = end + 1;
        } else if (end != text.size()) {
            return std::nullopt;
        }
    }

    const FrameRateSpec spec = get_rate_spec(rate);
    SmpteTimecode tc{};
    tc.hours = parts[0];
    tc.minutes = parts[1];
    tc.seconds = parts[2];
    tc.frames = parts[3];
    tc.drop_frame = spec.drop_frame;
    tc.negative = negative;

    if (!smpte_to_frame(tc, rate).has_value()) {
        return std::nullopt;
    }
    return tc;
}

[[nodiscard]] inline double frames_to_seconds(
    std::int64_t frame_index,
    TimecodeRate rate) noexcept {
    const FrameRateSpec spec = get_rate_spec(rate);
    return static_cast<double>(frame_index) * static_cast<double>(spec.den) /
           static_cast<double>(spec.num);
}

[[nodiscard]] inline std::int64_t seconds_to_frames(
    double seconds,
    TimecodeRate rate) noexcept {
    if (!std::isfinite(seconds)) {
        return 0;
    }
    const FrameRateSpec spec = get_rate_spec(rate);
    return static_cast<std::int64_t>(
        std::llround(seconds * static_cast<double>(spec.num) / static_cast<double>(spec.den)));
}

[[nodiscard]] inline std::int64_t frames_to_microseconds(
    std::int64_t frame_index,
    TimecodeRate rate) noexcept {
    const FrameRateSpec spec = get_rate_spec(rate);
    const bool neg = frame_index < 0;
    const std::int64_t abs_f = neg ? -frame_index : frame_index;
    const std::int64_t us_scale = 1'000'000LL * spec.den;
    const std::int64_t q = abs_f / spec.num;
    const std::int64_t r = abs_f % spec.num;
    const std::int64_t us = q * us_scale + (r * us_scale + spec.num / 2) / spec.num;
    return neg ? -us : us;
}

[[nodiscard]] inline std::int64_t microseconds_to_frames(
    std::int64_t microseconds,
    TimecodeRate rate) noexcept {
    const FrameRateSpec spec = get_rate_spec(rate);
    const bool neg = microseconds < 0;
    const std::int64_t abs_us = neg ? -microseconds : microseconds;
    const std::int64_t us_scale = 1'000'000LL * spec.den;
    const std::int64_t q = abs_us / us_scale;
    const std::int64_t r = abs_us % us_scale;
    const std::int64_t frames = q * spec.num + (r * spec.num + us_scale / 2) / us_scale;
    return neg ? -frames : frames;
}

[[nodiscard]] inline double microseconds_to_seconds(std::int64_t microseconds) noexcept {
    return static_cast<double>(microseconds) * 1.0e-6;
}

[[nodiscard]] inline std::int64_t seconds_to_microseconds(double seconds) noexcept {
    if (!std::isfinite(seconds)) {
        return 0;
    }
    return static_cast<std::int64_t>(std::llround(seconds * 1.0e6));
}

[[nodiscard]] inline std::int64_t seconds_to_samples(
    double seconds,
    double sample_rate) noexcept {
    if (!std::isfinite(seconds) || !std::isfinite(sample_rate) || sample_rate <= 0.0) {
        return 0;
    }
    return static_cast<std::int64_t>(std::llround(seconds * sample_rate));
}

[[nodiscard]] inline double samples_to_seconds(
    std::int64_t samples,
    double sample_rate) noexcept {
    if (!std::isfinite(sample_rate) || sample_rate <= 0.0) {
        return 0.0;
    }
    return static_cast<double>(samples) / sample_rate;
}

[[nodiscard]] inline std::int64_t frame_to_sample(
    std::int64_t frame_index,
    TimecodeRate rate,
    std::int64_t sample_rate_hz) noexcept {
    if (sample_rate_hz <= 0) {
        return 0;
    }
    const FrameRateSpec spec = get_rate_spec(rate);
    const bool neg = frame_index < 0;
    const std::uint64_t abs_f = neg
        ? (static_cast<std::uint64_t>(-(frame_index + 1)) + 1ULL)
        : static_cast<std::uint64_t>(frame_index);
    const std::uint64_t num = static_cast<std::uint64_t>(spec.num);
    const std::uint64_t den = static_cast<std::uint64_t>(spec.den);
    // Split quotient/remainder against spec.num to keep 64-bit integer math overflow-free.
    const std::uint64_t q = abs_f / num;
    const std::uint64_t r = abs_f % num;
    const std::uint64_t per_cycle = static_cast<std::uint64_t>(sample_rate_hz) * den;
    const std::uint64_t samples = q * per_cycle + (r * per_cycle + num / 2ULL) / num;
    const std::int64_t signed_samples = static_cast<std::int64_t>(samples);
    return neg ? -signed_samples : signed_samples;
}

[[nodiscard]] inline std::int64_t sample_to_frame(
    std::int64_t sample_index,
    TimecodeRate rate,
    std::int64_t sample_rate_hz) noexcept {
    if (sample_rate_hz <= 0) {
        return 0;
    }
    const FrameRateSpec spec = get_rate_spec(rate);
    const bool neg = sample_index < 0;
    const std::uint64_t abs_s = neg
        ? (static_cast<std::uint64_t>(-(sample_index + 1)) + 1ULL)
        : static_cast<std::uint64_t>(sample_index);
    const std::uint64_t num = static_cast<std::uint64_t>(spec.num);
    const std::uint64_t den = static_cast<std::uint64_t>(spec.den);
    const std::uint64_t per_cycle = static_cast<std::uint64_t>(sample_rate_hz) * den;
    const std::uint64_t q = abs_s / per_cycle;
    const std::uint64_t r = abs_s % per_cycle;
    const std::uint64_t r_num = r * num;
    const std::uint64_t extra_q = r_num / per_cycle;
    const std::uint64_t extra_rem = r_num % per_cycle;
    if (!neg) {
        return static_cast<std::int64_t>(q * num + extra_q);
    }
    // Floor toward -infinity so frame_to_sample(f_floor) <= sample_index < frame_to_sample(f_floor + 1).
    const std::uint64_t ceil_frames = q * num + extra_q + (extra_rem > 0ULL ? 1ULL : 0ULL);
    return -static_cast<std::int64_t>(ceil_frames);
}

[[nodiscard]] inline std::int64_t samples_in_video_frame(
    std::int64_t frame_index,
    TimecodeRate rate,
    std::int64_t sample_rate_hz) noexcept {
    if (sample_rate_hz <= 0) {
        return 0;
    }
    return frame_to_sample(frame_index + 1, rate, sample_rate_hz) -
           frame_to_sample(frame_index, rate, sample_rate_hz);
}

[[nodiscard]] inline double snap_seconds_to_frame(
    double seconds,
    TimecodeRate rate) noexcept {
    return frames_to_seconds(seconds_to_frames(seconds, rate), rate);
}

[[nodiscard]] inline std::int64_t snap_sample_to_frame_boundary(
    std::int64_t sample_index,
    TimecodeRate rate,
    std::int64_t sample_rate_hz) noexcept {
    if (sample_rate_hz <= 0) {
        return 0;
    }
    const std::int64_t f_floor = sample_to_frame(sample_index, rate, sample_rate_hz);
    const std::int64_t s0 = frame_to_sample(f_floor, rate, sample_rate_hz);
    const std::int64_t s1 = frame_to_sample(f_floor + 1, rate, sample_rate_hz);
    return (std::abs(sample_index - s0) <= std::abs(s1 - sample_index)) ? s0 : s1;
}

struct EqualSplitSegment {
    int index = 0;
    double start_sec = 0.0;
    double duration_sec = 0.0;
};

[[nodiscard]] inline std::vector<EqualSplitSegment> compute_equal_split_segments(
    double start_sec,
    double total_duration_sec,
    int parts,
    double min_segment_sec = 0.08) {
    std::vector<EqualSplitSegment> segments;
    if (!std::isfinite(total_duration_sec) || total_duration_sec <= 0.0 || !std::isfinite(start_sec)) {
        return segments;
    }
    const double safe_min = std::isfinite(min_segment_sec) ? std::max(0.02, min_segment_sec) : 0.08;
    const int req_parts = std::clamp(parts, 2, 50);
    const double max_ratio = std::clamp(std::floor(total_duration_sec / safe_min), 2.0, 50.0);
    const int max_by_min = static_cast<int>(max_ratio);
    const int feasible = (total_duration_sec >= safe_min * 2.0) ? std::clamp(req_parts, 2, max_by_min) : 1;
    segments.reserve(static_cast<std::size_t>(feasible));
    double prev_edge = start_sec;
    for (int i = 1; i <= feasible; ++i) {
        const double next_edge = (i < feasible)
            ? std::round((start_sec + (total_duration_sec * static_cast<double>(i)) / static_cast<double>(feasible)) * 100.0) / 100.0
            : std::round((start_sec + total_duration_sec) * 100.0) / 100.0;
        const double seg_dur = std::round(std::max(0.01, next_edge - prev_edge) * 100.0) / 100.0;
        segments.push_back(EqualSplitSegment{i, std::round(prev_edge * 100.0) / 100.0, seg_dur});
        prev_edge = next_edge;
    }
    return segments;
}

struct ClipInterval {
    int index = 0;
    int track_index = 0;
    double start_sec = 0.0;
    double duration_sec = 0.0;
};

[[nodiscard]] inline std::vector<ClipInterval> resolve_track_overlaps(
    std::vector<ClipInterval> intervals,
    double min_gap_sec = 0.0) {
    const double safe_gap = std::isfinite(min_gap_sec) ? std::max(0.0, min_gap_sec) : 0.0;
    for (auto& item : intervals) {
        item.start_sec = std::isfinite(item.start_sec) ? std::max(0.0, item.start_sec) : 0.0;
        item.duration_sec = std::isfinite(item.duration_sec) ? std::max(0.01, item.duration_sec) : 0.01;
    }
    std::stable_sort(
        intervals.begin(),
        intervals.end(),
        [](const ClipInterval& a, const ClipInterval& b) {
            if (a.track_index != b.track_index) {
                return a.track_index < b.track_index;
            }
            if (a.start_sec != b.start_sec) {
                return a.start_sec < b.start_sec;
            }
            return a.index < b.index;
        });

    bool has_track = false;
    int current_track = 0;
    double track_cursor = 0.0;
    for (auto& item : intervals) {
        item.start_sec = std::max(0.0, item.start_sec);
        item.duration_sec = std::max(0.01, item.duration_sec);
        if (!has_track || item.track_index != current_track) {
            has_track = true;
            current_track = item.track_index;
            track_cursor = item.start_sec + item.duration_sec;
            continue;
        }
        const double min_start = track_cursor + safe_gap;
        if (item.start_sec + 1e-6 < min_start) {
            item.start_sec = std::round(min_start * 1000.0) / 1000.0;
        }
        track_cursor = item.start_sec + item.duration_sec;
    }
    return intervals;
}

}  // namespace tdocut::timecode

#endif  // TDOCUT_TIMECODE_HPP
