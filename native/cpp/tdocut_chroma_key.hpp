#ifndef TDOCUT_CHROMA_KEY_HPP
#define TDOCUT_CHROMA_KEY_HPP

#include <algorithm>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <vector>

namespace tdocut::chroma {

enum class KeyScreenColor {
    Green,
    Blue,
    Custom
};

struct YCbCrSample {
    double y = 0.0;
    double cb = 0.0;
    double cr = 0.0;
};

struct ChromaKeyConfig {
    KeyScreenColor screen = KeyScreenColor::Green;
    std::uint8_t custom_r = 0;
    std::uint8_t custom_g = 255;
    std::uint8_t custom_b = 0;
    double similarity = 0.22;
    double smoothness = 0.12;
    double spill_suppression = 0.85;
    double edge_gamma = 1.0;
    bool feather_edges = true;
    bool premultiply_alpha = false;
};

[[nodiscard]] inline YCbCrSample rgb_to_ycbcr_rec709(double r, double g, double b) noexcept {
    const double rc = std::clamp(std::isfinite(r) ? r : 0.0, 0.0, 1.0);
    const double gc = std::clamp(std::isfinite(g) ? g : 0.0, 0.0, 1.0);
    const double bc = std::clamp(std::isfinite(b) ? b : 0.0, 0.0, 1.0);
    const double y = 0.2126 * rc + 0.7152 * gc + 0.0722 * bc;
    const double cb = (bc - y) / 1.8556;
    const double cr = (rc - y) / 1.5748;
    return YCbCrSample{y, cb, cr};
}

[[nodiscard]] inline YCbCrSample rgb_u8_to_ycbcr_rec709(
    std::uint8_t r,
    std::uint8_t g,
    std::uint8_t b) noexcept {
    constexpr double kInv255 = 1.0 / 255.0;
    return rgb_to_ycbcr_rec709(
        static_cast<double>(r) * kInv255,
        static_cast<double>(g) * kInv255,
        static_cast<double>(b) * kInv255);
}

[[nodiscard]] inline double eval_chroma_distance(
    const YCbCrSample& pixel,
    const YCbCrSample& key) noexcept {
    return std::hypot(pixel.cb - key.cb, pixel.cr - key.cr);
}

[[nodiscard]] inline double eval_matte_alpha(
    double chroma_dist,
    double similarity,
    double smoothness,
    double edge_gamma = 1.0) noexcept {
    const double sim = std::clamp(std::isfinite(similarity) ? similarity : 0.22, 0.0, 1.0);
    const double smooth = std::clamp(std::isfinite(smoothness) ? smoothness : 0.12, 1.0e-5, 1.0);
    if (!std::isfinite(chroma_dist) || chroma_dist <= sim) {
        return 0.0;
    }
    if (chroma_dist >= sim + smooth) {
        return 1.0;
    }
    const double t = (chroma_dist - sim) / smooth;
    const double matte = t * t * (3.0 - 2.0 * t);
    const double gamma = std::clamp(std::isfinite(edge_gamma) ? edge_gamma : 1.0, 0.25, 4.0);
    return (std::abs(gamma - 1.0) < 1.0e-6) ? matte : std::pow(matte, gamma);
}

inline void suppress_spill_rgb(
    double& r,
    double& g,
    double& b,
    KeyScreenColor screen,
    double spill_amount) noexcept {
    const double spill = std::clamp(std::isfinite(spill_amount) ? spill_amount : 0.0, 0.0, 1.0);
    if (spill <= 0.0) {
        return;
    }
    if (screen == KeyScreenColor::Green) {
        const double limit = 0.5 * (r + b);
        if (g > limit) {
            g -= spill * (g - limit);
        }
    } else if (screen == KeyScreenColor::Blue) {
        const double limit = 0.5 * (r + g);
        if (b > limit) {
            b -= spill * (b - limit);
        }
    } else {
        // Custom screen: neutralize dominant chroma excess toward pixel luminance.
        const double max_ch = std::max({r, g, b});
        const double min_ch = std::min({r, g, b});
        const double luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        if (max_ch - min_ch > 1.0e-4) {
            const double blend = spill * 0.35;
            r += (luma - r) * blend;
            g += (luma - g) * blend;
            b += (luma - b) * blend;
        }
    }
}

inline bool feather_matte_alpha_rgba(
    std::uint8_t* rgba,
    int width,
    int height,
    double mix = 0.5) {
    if (rgba == nullptr || width <= 0 || height <= 0) {
        return false;
    }
    if (width < 3 || height < 3) {
        return true;
    }
    const double blend = std::clamp(std::isfinite(mix) ? mix : 0.5, 0.0, 1.0);
    const std::size_t count = static_cast<std::size_t>(width) * static_cast<std::size_t>(height);
    std::vector<std::uint8_t> alpha_copy(count);
    for (std::size_t i = 0; i < count; ++i) {
        alpha_copy[i] = rgba[i * 4 + 3];
    }

    for (int y = 0; y < height; ++y) {
        for (int x = 0; x < width; ++x) {
            const std::size_t idx = static_cast<std::size_t>(y) * static_cast<std::size_t>(width) +
                                    static_cast<std::size_t>(x);
            const std::uint8_t center = alpha_copy[idx];
            // Only soften partial-edge pixels, leaving solid opaque/transparent interiors crisp.
            if (center == 0 || center == 255) {
                continue;
            }
            double sum = 0.0;
            int taps = 0;
            for (int dy = -1; dy <= 1; ++dy) {
                const int ny = std::clamp(y + dy, 0, height - 1);
                for (int dx = -1; dx <= 1; ++dx) {
                    const int nx = std::clamp(x + dx, 0, width - 1);
                    const std::size_t nidx =
                        static_cast<std::size_t>(ny) * static_cast<std::size_t>(width) +
                        static_cast<std::size_t>(nx);
                    sum += static_cast<double>(alpha_copy[nidx]);
                    ++taps;
                }
            }
            const double avg = sum / static_cast<double>(taps);
            const double smoothed = static_cast<double>(center) * (1.0 - blend) + avg * blend;
            const long rounded = std::lround(smoothed);
            rgba[idx * 4 + 3] = static_cast<std::uint8_t>(std::clamp(rounded, 0L, 255L));
        }
    }
    return true;
}

inline bool apply_chroma_key_rgba(
    std::uint8_t* rgba,
    int width,
    int height,
    const ChromaKeyConfig& cfg = ChromaKeyConfig{}) {
    if (rgba == nullptr || width <= 0 || height <= 0) {
        return false;
    }

    YCbCrSample key_ycc{};
    switch (cfg.screen) {
        case KeyScreenColor::Green:
            key_ycc = rgb_u8_to_ycbcr_rec709(0, 255, 0);
            break;
        case KeyScreenColor::Blue:
            key_ycc = rgb_u8_to_ycbcr_rec709(0, 0, 255);
            break;
        case KeyScreenColor::Custom:
            key_ycc = rgb_u8_to_ycbcr_rec709(cfg.custom_r, cfg.custom_g, cfg.custom_b);
            break;
    }

    constexpr double kInv255 = 1.0 / 255.0;
    const std::size_t pixel_count =
        static_cast<std::size_t>(width) * static_cast<std::size_t>(height);

    for (std::size_t i = 0; i < pixel_count; ++i) {
        const std::size_t off = i * 4;
        double r = static_cast<double>(rgba[off + 0]) * kInv255;
        double g = static_cast<double>(rgba[off + 1]) * kInv255;
        double b = static_cast<double>(rgba[off + 2]) * kInv255;
        const double orig_a = static_cast<double>(rgba[off + 3]) * kInv255;

        const YCbCrSample px_ycc = rgb_to_ycbcr_rec709(r, g, b);
        const double dist = eval_chroma_distance(px_ycc, key_ycc);
        const double matte = eval_matte_alpha(dist, cfg.similarity, cfg.smoothness, cfg.edge_gamma);
        const double out_a = std::clamp(orig_a * matte, 0.0, 1.0);

        if (matte < 1.0) {
            const double edge_spill = cfg.spill_suppression * (1.0 - matte * 0.5);
            suppress_spill_rgb(r, g, b, cfg.screen, edge_spill);
        }

        if (cfg.premultiply_alpha) {
            r *= out_a;
            g *= out_a;
            b *= out_a;
        }

        const auto to_u8 = [](double v) noexcept -> std::uint8_t {
            const long rounded = std::lround(std::clamp(v, 0.0, 1.0) * 255.0);
            return static_cast<std::uint8_t>(std::clamp(rounded, 0L, 255L));
        };

        rgba[off + 0] = to_u8(r);
        rgba[off + 1] = to_u8(g);
        rgba[off + 2] = to_u8(b);
        rgba[off + 3] = to_u8(out_a);
    }

    if (cfg.feather_edges) {
        std::vector<std::uint8_t> old_alpha;
        if (cfg.premultiply_alpha) {
            old_alpha.resize(pixel_count);
            for (std::size_t i = 0; i < pixel_count; ++i) {
                old_alpha[i] = rgba[i * 4 + 3];
            }
        }
        feather_matte_alpha_rgba(rgba, width, height, 0.45);
        if (cfg.premultiply_alpha) {
            for (std::size_t i = 0; i < pixel_count; ++i) {
                const std::uint8_t prev_a = old_alpha[i];
                const std::uint8_t next_a = rgba[i * 4 + 3];
                if (next_a == prev_a) continue;
                const std::size_t off = i * 4;
                if (prev_a == 0 || next_a == 0) {
                    rgba[off + 0] = 0;
                    rgba[off + 1] = 0;
                    rgba[off + 2] = 0;
                } else {
                    const double ratio = static_cast<double>(next_a) / static_cast<double>(prev_a);
                    for (std::size_t ch = 0; ch < 3; ++ch) {
                        const double scaled = std::min(static_cast<double>(next_a), static_cast<double>(rgba[off + ch]) * ratio);
                        rgba[off + ch] = static_cast<std::uint8_t>(std::clamp(std::lround(scaled), 0L, 255L));
                    }
                }
            }
        }
    }
    return true;
}

}  // namespace tdocut::chroma

#endif  // TDOCUT_CHROMA_KEY_HPP
