#ifndef TDOCUT_AUDIO_DSP_HPP
#define TDOCUT_AUDIO_DSP_HPP

#include <algorithm>
#include <array>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <vector>

namespace tdocut::audio {

inline constexpr double kMinFloorLinear = 1.0e-12;
inline constexpr double kSilenceDbfs = -120.0;

[[nodiscard]] inline double db_to_linear(double db) noexcept {
    if (!std::isfinite(db)) {
        return 1.0;
    }
    return std::pow(10.0, db / 20.0);
}

[[nodiscard]] inline double linear_to_db(double lin) noexcept {
    const double abs_lin = std::abs(lin);
    if (!std::isfinite(abs_lin) || abs_lin <= kMinFloorLinear) {
        return kSilenceDbfs;
    }
    return std::max(kSilenceDbfs, 20.0 * std::log10(abs_lin));
}

struct SoftLimiterConfig {
    double threshold_dbfs = -3.0;
    double ceiling_dbfs = -0.3;
    double drive = 1.5;
    double makeup_db = 0.0;
};

[[nodiscard]] inline float soft_limit_sample(
    float sample,
    const SoftLimiterConfig& cfg = SoftLimiterConfig{}) noexcept {
    if (!std::isfinite(sample)) {
        return 0.0F;
    }

    const double makeup = db_to_linear(std::clamp(std::isfinite(cfg.makeup_db) ? cfg.makeup_db : 0.0, -24.0, 24.0));
    const double thresh = std::clamp(db_to_linear(std::clamp(std::isfinite(cfg.threshold_dbfs) ? cfg.threshold_dbfs : -1.5, -36.0, -0.1)), 0.01, 0.99);
    const double ceiling = std::clamp(db_to_linear(std::clamp(std::isfinite(cfg.ceiling_dbfs) ? cfg.ceiling_dbfs : -0.3, -12.0, 0.0)), 0.05, 1.0);
    const double drive = std::clamp(std::isfinite(cfg.drive) ? cfg.drive : 1.5, 0.5, 8.0);

    const double x = static_cast<double>(sample) * makeup;
    const double ax = std::abs(x);
    if (ax <= thresh) {
        return static_cast<float>(std::clamp(x, -ceiling, ceiling));
    }

    const double sign = x < 0.0 ? -1.0 : 1.0;
    const double headroom = std::max(1.0e-4, ceiling - thresh);
    const double excess = ax - thresh;
    const double shaped = thresh + headroom * std::tanh((excess * drive) / headroom);
    return static_cast<float>(sign * std::min(shaped, ceiling));
}

inline std::size_t soft_limit_interleaved(
    float* pcm,
    std::size_t frame_count,
    std::size_t channels,
    const SoftLimiterConfig& cfg = SoftLimiterConfig{}) noexcept {
    if (pcm == nullptr || frame_count == 0 || channels == 0) {
        return 0;
    }
    const std::size_t total = frame_count * channels;
    for (std::size_t i = 0; i < total; ++i) {
        pcm[i] = soft_limit_sample(pcm[i], cfg);
    }
    return total;
}

[[nodiscard]] inline double compute_rms_dbfs(
    const float* pcm,
    std::size_t sample_count) noexcept {
    if (pcm == nullptr || sample_count == 0) {
        return kSilenceDbfs;
    }
    double sum_sq = 0.0;
    std::size_t valid_count = 0;
    for (std::size_t i = 0; i < sample_count; ++i) {
        const float v = pcm[i];
        if (std::isfinite(v)) {
            sum_sq += static_cast<double>(v) * static_cast<double>(v);
            ++valid_count;
        }
    }
    if (valid_count == 0) {
        return kSilenceDbfs;
    }
    const double rms = std::sqrt(sum_sq / static_cast<double>(valid_count));
    return linear_to_db(rms);
}

[[nodiscard]] inline std::vector<double> compute_channel_rms_dbfs(
    const float* pcm,
    std::size_t frame_count,
    std::size_t channels) {
    std::vector<double> out(channels, kSilenceDbfs);
    if (pcm == nullptr || frame_count == 0 || channels == 0) {
        return out;
    }
    std::vector<double> sum_sq(channels, 0.0);
    std::vector<std::size_t> valid_count(channels, 0);
    for (std::size_t f = 0; f < frame_count; ++f) {
        const std::size_t base = f * channels;
        for (std::size_t ch = 0; ch < channels; ++ch) {
            const float v = pcm[base + ch];
            if (std::isfinite(v)) {
                sum_sq[ch] += static_cast<double>(v) * static_cast<double>(v);
                ++valid_count[ch];
            }
        }
    }
    for (std::size_t ch = 0; ch < channels; ++ch) {
        if (valid_count[ch] > 0) {
            out[ch] = linear_to_db(std::sqrt(sum_sq[ch] / static_cast<double>(valid_count[ch])));
        }
    }
    return out;
}

struct BiquadCoeffs {
    double b0 = 1.0;
    double b1 = 0.0;
    double b2 = 0.0;
    double a1 = 0.0;
    double a2 = 0.0;
};

struct BiquadState {
    double x1 = 0.0;
    double x2 = 0.0;
    double y1 = 0.0;
    double y2 = 0.0;

    double process(double x, const BiquadCoeffs& c) noexcept {
        const double y = c.b0 * x + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
        x2 = x1;
        x1 = x;
        y2 = y1;
        y1 = y;
        return y;
    }
};

class KWeightingFilterBank {
public:
    explicit KWeightingFilterBank(std::size_t channels = 2, double sample_rate = 48000.0)
        : channels_(std::clamp<std::size_t>(channels, 1, 16)),
          sample_rate_(std::clamp(std::isfinite(sample_rate) ? sample_rate : 48000.0, 8000.0, 192000.0)),
          shelf_states_(channels_),
          hpf_states_(channels_) {
        compute_coefficients();
    }

    void reset() noexcept {
        for (auto& st : shelf_states_) {
            st = BiquadState{};
        }
        for (auto& st : hpf_states_) {
            st = BiquadState{};
        }
    }

    [[nodiscard]] double process_sample(std::size_t channel, float sample) noexcept {
        if (!std::isfinite(sample) || channel >= channels_) {
            return 0.0;
        }
        const double s1 = shelf_states_[channel].process(static_cast<double>(sample), shelf_);
        return hpf_states_[channel].process(s1, hpf_);
    }

    [[nodiscard]] double measure_integrated_lufs(
        const float* interleaved_pcm,
        std::size_t frame_count) {
        if (interleaved_pcm == nullptr || frame_count == 0) {
            return -70.0;
        }
        reset();
        std::vector<double> ch_energy(channels_, 0.0);
        for (std::size_t f = 0; f < frame_count; ++f) {
            const std::size_t base = f * channels_;
            for (std::size_t ch = 0; ch < channels_; ++ch) {
                const double y = process_sample(ch, interleaved_pcm[base + ch]);
                ch_energy[ch] += y * y;
            }
        }
        const double inv_frames = 1.0 / static_cast<double>(frame_count);
        double weighted_sum = 0.0;
        for (std::size_t ch = 0; ch < channels_; ++ch) {
            // ITU-R BS.1770-4 channel weight: 1.0 for L/R/C, 1.41 for surround channels (idx 4,5, and 6,7 in 7.1), 0.0 for LFE (idx 3)
            double g = 1.0;
            if (channels_ >= 6 && ch == 3) {
                g = 0.0;
            } else if ((channels_ >= 6 && (ch == 4 || ch == 5)) || (channels_ >= 8 && (ch == 6 || ch == 7))) {
                g = 1.41;
            }
            weighted_sum += g * (ch_energy[ch] * inv_frames);
        }
        if (weighted_sum <= kMinFloorLinear) {
            return -70.0;
        }
        return std::max(-70.0, -0.691 + 10.0 * std::log10(weighted_sum));
    }

private:
    void compute_coefficients() noexcept {
        constexpr double kPi = 3.14159265358979323846;

        // Stage 1: ITU-R BS.1770-4 pre-filter high shelf (+4 dB at ~1681.97 Hz)
        {
            const double f0 = 1681.974450955533;
            const double gain_db = 3.999843853973347;
            const double q = 0.7071752369554196;
            const double k = std::tan(kPi * f0 / sample_rate_);
            const double vh = std::pow(10.0, gain_db / 20.0);
            const double vb = std::pow(vh, 0.4996667741545416);
            const double a0 = 1.0 + k / q + k * k;
            shelf_.b0 = (vh + vb * k / q + k * k) / a0;
            shelf_.b1 = 2.0 * (k * k - vh) / a0;
            shelf_.b2 = (vh - vb * k / q + k * k) / a0;
            shelf_.a1 = 2.0 * (k * k - 1.0) / a0;
            shelf_.a2 = (1.0 - k / q + k * k) / a0;
        }

        // Stage 2: Revised Low-frequency B-weighting (RLB) 2nd-order HPF (~38.135 Hz)
        {
            const double f0 = 38.13547087602444;
            const double q = 0.5003270373238773;
            const double k = std::tan(kPi * f0 / sample_rate_);
            const double a0 = 1.0 + k / q + k * k;
            hpf_.b0 = 1.0 / a0;
            hpf_.b1 = -2.0 / a0;
            hpf_.b2 = 1.0 / a0;
            hpf_.a1 = 2.0 * (k * k - 1.0) / a0;
            hpf_.a2 = (1.0 - k / q + k * k) / a0;
        }
    }

    std::size_t channels_;
    double sample_rate_;
    BiquadCoeffs shelf_{};
    BiquadCoeffs hpf_{};
    std::vector<BiquadState> shelf_states_;
    std::vector<BiquadState> hpf_states_;
};

[[nodiscard]] inline double compute_lufs_gain_scalar(
    double measured_lufs,
    double target_lufs = -14.0,
    double max_boost_db = 18.0) noexcept {
    if (!std::isfinite(measured_lufs) || !std::isfinite(target_lufs)) {
        return 1.0;
    }
    const double hi_boost = std::clamp(std::isfinite(max_boost_db) ? max_boost_db : 18.0, -24.0, 48.0);
    const double delta_db = std::clamp(target_lufs - measured_lufs, -24.0, hi_boost);
    return db_to_linear(delta_db);
}

struct DuckingConfig {
    double threshold_dbfs = -28.0;
    double duck_amount_db = -10.0;
    double attack_ms = 15.0;
    double release_ms = 220.0;
    double hold_ms = 60.0;
};

class StereoDucker {
public:
    explicit StereoDucker(
        double sample_rate = 48000.0,
        DuckingConfig config = DuckingConfig{}) noexcept
        : sample_rate_(std::clamp(std::isfinite(sample_rate) ? sample_rate : 48000.0, 8000.0, 192000.0)),
          config_(config) {
        update_coefficients();
    }

    void set_config(DuckingConfig config) noexcept {
        config_ = config;
        update_coefficients();
    }

    void reset() noexcept {
        env_level_ = 0.0;
        gain_smooth_ = 1.0;
        hold_counter_ = 0;
    }

    [[nodiscard]] double current_gain() const noexcept {
        return gain_smooth_;
    }

    std::size_t process_interleaved(
        float* bed_pcm,
        const float* guide_pcm,
        std::size_t frame_count,
        std::size_t bed_channels = 2,
        std::size_t guide_channels = 1) noexcept {
        if (bed_pcm == nullptr || guide_pcm == nullptr ||
            frame_count == 0 || bed_channels == 0 || guide_channels == 0) {
            return 0;
        }

        const double thresh_lin = db_to_linear(std::clamp(config_.threshold_dbfs, -60.0, -1.0));
        const double duck_lin = db_to_linear(std::clamp(config_.duck_amount_db, -36.0, 0.0));

        for (std::size_t f = 0; f < frame_count; ++f) {
            double peak = 0.0;
            const std::size_t g_base = f * guide_channels;
            for (std::size_t ch = 0; ch < guide_channels; ++ch) {
                const float gs = guide_pcm[g_base + ch];
                if (std::isfinite(gs)) {
                    peak = std::max(peak, static_cast<double>(std::abs(gs)));
                }
            }

            if (peak > env_level_) {
                env_level_ = env_attack_ * env_level_ + (1.0 - env_attack_) * peak;
            } else {
                env_level_ = env_release_ * env_level_ + (1.0 - env_release_) * peak;
            }

            double target_gain = 1.0;
            if (env_level_ >= thresh_lin) {
                hold_counter_ = hold_samples_;
                target_gain = duck_lin;
            } else if (hold_counter_ > 0) {
                --hold_counter_;
                target_gain = duck_lin;
            }

            if (target_gain < gain_smooth_) {
                gain_smooth_ = env_attack_ * gain_smooth_ + (1.0 - env_attack_) * target_gain;
            } else {
                gain_smooth_ = env_release_ * gain_smooth_ + (1.0 - env_release_) * target_gain;
            }

            const std::size_t b_base = f * bed_channels;
            for (std::size_t ch = 0; ch < bed_channels; ++ch) {
                const float s = bed_pcm[b_base + ch];
                bed_pcm[b_base + ch] = std::isfinite(s)
                    ? static_cast<float>(static_cast<double>(s) * gain_smooth_)
                    : 0.0F;
            }
        }
        return frame_count;
    }

private:
    void update_coefficients() noexcept {
        const double safe_attack_ms = std::isfinite(config_.attack_ms) ? config_.attack_ms : 15.0;
        const double safe_release_ms = std::isfinite(config_.release_ms) ? config_.release_ms : 220.0;
        const double safe_hold_ms = std::clamp(std::isfinite(config_.hold_ms) ? config_.hold_ms : 60.0, 0.0, 10000.0);
        const double attack_sec = std::max(0.001, safe_attack_ms * 0.001);
        const double release_sec = std::max(0.005, safe_release_ms * 0.001);
        env_attack_ = std::exp(-1.0 / (sample_rate_ * attack_sec));
        env_release_ = std::exp(-1.0 / (sample_rate_ * release_sec));
        hold_samples_ = static_cast<std::size_t>(safe_hold_ms * 0.001 * sample_rate_);
    }

    double sample_rate_;
    DuckingConfig config_;
    double env_attack_ = 0.0;
    double env_release_ = 0.0;
    std::size_t hold_samples_ = 0;
    double env_level_ = 0.0;
    double gain_smooth_ = 1.0;
    std::size_t hold_counter_ = 0;
};

}  // namespace tdocut::audio

#endif  // TDOCUT_AUDIO_DSP_HPP
