#ifndef TDOCUT_WAVEFORM_PEAKS_HPP
#define TDOCUT_WAVEFORM_PEAKS_HPP

#include <algorithm>
#include <cmath>
#include <cstddef>
#include <vector>

namespace tdocut::waveform {

inline constexpr double kMinFloorLinear = 1.0e-12;
inline constexpr double kSilenceDbfs = -120.0;

struct PeakBin {
    float min_val = 0.0F;
    float max_val = 0.0F;
    float rms = 0.0F;
    float peak_abs = 0.0F;
};

struct SilenceSegment {
    std::size_t start_frame = 0;
    std::size_t end_frame = 0;
    double start_sec = 0.0;
    double end_sec = 0.0;
    double avg_dbfs = kSilenceDbfs;
};

struct SilenceDetectConfig {
    double threshold_dbfs = -45.0;
    double min_duration_ms = 250.0;
    std::size_t window_frames = 256;
};

struct TransientEvent {
    std::size_t frame_index = 0;
    double time_sec = 0.0;
    double strength_db = 0.0;
    double peak_dbfs = kSilenceDbfs;
};

struct TransientDetectConfig {
    double flux_threshold_db = 6.0;
    double min_peak_dbfs = -36.0;
    double min_gap_ms = 60.0;
    std::size_t short_window_frames = 128;
    std::size_t long_window_frames = 1024;
};

[[nodiscard]] inline double linear_to_dbfs(
    double linear,
    double floor_dbfs = kSilenceDbfs) noexcept {
    const double safe_floor = std::isfinite(floor_dbfs) ? floor_dbfs : kSilenceDbfs;
    const double abs_lin = std::abs(linear);
    if (!std::isfinite(abs_lin) || abs_lin <= kMinFloorLinear) {
        return safe_floor;
    }
    return std::max(safe_floor, 20.0 * std::log10(abs_lin));
}

[[nodiscard]] inline double dbfs_to_linear(double dbfs) noexcept {
    if (!std::isfinite(dbfs)) {
        return 0.0;
    }
    if (dbfs <= kSilenceDbfs) {
        return 0.0;
    }
    return std::pow(10.0, dbfs / 20.0);
}

[[nodiscard]] inline double bin_peak_dbfs(const PeakBin& bin) noexcept {
    return linear_to_dbfs(static_cast<double>(bin.peak_abs));
}

[[nodiscard]] inline double bin_rms_dbfs(const PeakBin& bin) noexcept {
    return linear_to_dbfs(static_cast<double>(bin.rms));
}

[[nodiscard]] inline std::vector<PeakBin> downsample_peaks(
    const float* pcm,
    std::size_t frame_count,
    std::size_t channels,
    std::size_t target_bins,
    std::size_t channel_index = 0) {
    if (pcm == nullptr || frame_count == 0 || channels == 0 ||
        target_bins == 0 || channel_index >= channels) {
        return {};
    }

    const std::size_t bins = std::min(target_bins, frame_count);
    std::vector<PeakBin> out(bins);

    for (std::size_t b = 0; b < bins; ++b) {
        const std::size_t f_start = static_cast<std::size_t>(
            (static_cast<std::uint64_t>(b) * static_cast<std::uint64_t>(frame_count)) /
            static_cast<std::uint64_t>(bins));
        const std::size_t f_end = std::max(
            f_start + 1,
            static_cast<std::size_t>(
                (static_cast<std::uint64_t>(b + 1) * static_cast<std::uint64_t>(frame_count)) /
                static_cast<std::uint64_t>(bins)));

        float min_v = 0.0F;
        float max_v = 0.0F;
        double sum_sq = 0.0;
        std::size_t valid = 0;
        bool initialized = false;

        for (std::size_t f = f_start; f < f_end; ++f) {
            const float v = pcm[f * channels + channel_index];
            if (!std::isfinite(v)) {
                continue;
            }
            if (!initialized) {
                min_v = v;
                max_v = v;
                initialized = true;
            } else {
                min_v = std::min(min_v, v);
                max_v = std::max(max_v, v);
            }
            sum_sq += static_cast<double>(v) * static_cast<double>(v);
            ++valid;
        }

        if (initialized && valid > 0) {
            PeakBin& pb = out[b];
            pb.min_val = min_v;
            pb.max_val = max_v;
            pb.rms = static_cast<float>(std::sqrt(sum_sq / static_cast<double>(valid)));
            pb.peak_abs = std::max(std::abs(min_v), std::abs(max_v));
        }
    }

    return out;
}

[[nodiscard]] inline std::vector<SilenceSegment> detect_silence_segments(
    const float* pcm,
    std::size_t frame_count,
    std::size_t channels,
    double sample_rate,
    const SilenceDetectConfig& cfg = SilenceDetectConfig{}) {
    std::vector<SilenceSegment> segments;
    if (pcm == nullptr || frame_count == 0 || channels == 0 ||
        !std::isfinite(sample_rate) || sample_rate <= 0.0) {
        return segments;
    }

    const std::size_t win = std::clamp<std::size_t>(cfg.window_frames, 16, 16384);
    const double thresh_db = std::clamp(
        std::isfinite(cfg.threshold_dbfs) ? cfg.threshold_dbfs : -45.0, -110.0, -1.0);
    const double min_dur_sec = std::max(0.0, (std::isfinite(cfg.min_duration_ms) ? cfg.min_duration_ms : 0.0) * 0.001);
    const double min_frames_d = std::clamp(min_dur_sec * sample_rate, 0.0, static_cast<double>(frame_count));
    const std::size_t min_frames = static_cast<std::size_t>(std::llround(min_frames_d));

    bool in_silence = false;
    std::size_t seg_start = 0;
    double seg_energy_sum = 0.0;
    std::size_t seg_sample_count = 0;

    const auto finalize_segment = [&](std::size_t seg_end) {
        if (seg_end <= seg_start) {
            return;
        }
        const std::size_t len = seg_end - seg_start;
        if (len >= min_frames && seg_sample_count > 0) {
            const double rms = std::sqrt(seg_energy_sum / static_cast<double>(seg_sample_count));
            segments.push_back(SilenceSegment{
                seg_start,
                seg_end,
                static_cast<double>(seg_start) / sample_rate,
                static_cast<double>(seg_end) / sample_rate,
                linear_to_dbfs(rms)
            });
        }
    };

    for (std::size_t start = 0; start < frame_count; start += win) {
        const std::size_t end = std::min(frame_count, start + win);
        double sum_sq = 0.0;
        std::size_t valid = 0;
        for (std::size_t f = start; f < end; ++f) {
            const std::size_t base = f * channels;
            for (std::size_t ch = 0; ch < channels; ++ch) {
                const float v = pcm[base + ch];
                if (std::isfinite(v)) {
                    sum_sq += static_cast<double>(v) * static_cast<double>(v);
                    ++valid;
                }
            }
        }
        const double rms = (valid > 0) ? std::sqrt(sum_sq / static_cast<double>(valid)) : 0.0;
        const double db = linear_to_dbfs(rms);

        if (db <= thresh_db) {
            if (!in_silence) {
                in_silence = true;
                seg_start = start;
                seg_energy_sum = 0.0;
                seg_sample_count = 0;
            }
            seg_energy_sum += sum_sq;
            seg_sample_count += valid;
        } else if (in_silence) {
            finalize_segment(start);
            in_silence = false;
        }
    }

    if (in_silence) {
        finalize_segment(frame_count);
    }

    return segments;
}

[[nodiscard]] inline std::vector<TransientEvent> detect_transients(
    const float* pcm,
    std::size_t frame_count,
    std::size_t channels,
    double sample_rate,
    const TransientDetectConfig& cfg = TransientDetectConfig{}) {
    std::vector<TransientEvent> events;
    if (pcm == nullptr || frame_count == 0 || channels == 0 ||
        !std::isfinite(sample_rate) || sample_rate <= 0.0) {
        return events;
    }

    const std::size_t short_w = std::clamp<std::size_t>(cfg.short_window_frames, 8, 4096);
    const std::size_t long_w = std::max(short_w * 2, std::clamp<std::size_t>(cfg.long_window_frames, 32, 32768));
    const double flux_thresh = std::clamp(
        std::isfinite(cfg.flux_threshold_db) ? cfg.flux_threshold_db : 6.0, 1.0, 48.0);
    const double min_peak_db = std::clamp(
        std::isfinite(cfg.min_peak_dbfs) ? cfg.min_peak_dbfs : -36.0, -100.0, -0.5);
    const double safe_gap_ms = std::isfinite(cfg.min_gap_ms) ? std::max(1.0, cfg.min_gap_ms) : 1.0;
    const double min_gap_d = std::clamp(safe_gap_ms * 0.001 * sample_rate, 1.0, static_cast<double>(frame_count));
    const std::size_t min_gap_frames = static_cast<std::size_t>(std::llround(min_gap_d));

    // Build per-frame squared energy and peak magnitude prefix sums for O(N) window queries.
    std::vector<double> prefix_sq(frame_count + 1, 0.0);
    std::vector<float> frame_peak(frame_count, 0.0F);
    const double inv_ch = 1.0 / static_cast<double>(channels);

    for (std::size_t f = 0; f < frame_count; ++f) {
        const std::size_t base = f * channels;
        double sq = 0.0;
        float pk = 0.0F;
        for (std::size_t ch = 0; ch < channels; ++ch) {
            const float v = pcm[base + ch];
            if (std::isfinite(v)) {
                const double dv = static_cast<double>(v);
                sq += dv * dv;
                pk = std::max(pk, std::abs(v));
            }
        }
        prefix_sq[f + 1] = prefix_sq[f] + sq * inv_ch;
        frame_peak[f] = pk;
    }

    const std::size_t hop = std::max<std::size_t>(1, short_w / 2);
    std::size_t last_event_frame = 0;
    bool has_event = false;

    for (std::size_t f = 0; f + short_w <= frame_count; f += hop) {
        if (has_event && (f <= last_event_frame || (f - last_event_frame) < min_gap_frames)) {
            continue;
        }

        const double short_energy = (prefix_sq[f + short_w] - prefix_sq[f]) / static_cast<double>(short_w);
        const double short_db = linear_to_dbfs(std::sqrt(short_energy));

        // Preceding long-window baseline before frame f (if at start, use baseline floor).
        double long_db = kSilenceDbfs;
        if (f > 0) {
            const std::size_t l_start = (f > long_w) ? (f - long_w) : 0;
            const std::size_t l_len = f - l_start;
            const double long_energy = (prefix_sq[f] - prefix_sq[l_start]) / static_cast<double>(l_len);
            long_db = linear_to_dbfs(std::sqrt(long_energy));
        }

        float win_peak = 0.0F;
        std::size_t peak_frame = f;
        for (std::size_t k = f; k < f + short_w; ++k) {
            if (frame_peak[k] > win_peak) {
                win_peak = frame_peak[k];
                peak_frame = k;
            }
        }
        const double peak_db = linear_to_dbfs(static_cast<double>(win_peak));
        const double flux_db = short_db - long_db;

        if (peak_db >= min_peak_db && flux_db >= flux_thresh) {
            if (!has_event ||
                (peak_frame > last_event_frame && (peak_frame - last_event_frame) >= min_gap_frames)) {
                events.push_back(TransientEvent{
                    peak_frame,
                    static_cast<double>(peak_frame) / sample_rate,
                    flux_db,
                    peak_db
                });
                last_event_frame = peak_frame;
                has_event = true;
            }
        }
    }

    return events;
}

}  // namespace tdocut::waveform

#endif  // TDOCUT_WAVEFORM_PEAKS_HPP
