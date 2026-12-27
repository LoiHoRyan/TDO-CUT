#ifndef TDOCUT_COLOR_SPACES_HPP
#define TDOCUT_COLOR_SPACES_HPP

#include <algorithm>
#include <array>
#include <cmath>
#include <cstddef>
#include <cstdint>

namespace tdocut::color {

enum class TransferFunction {
    Linear,
    Srgb,
    Rec709,
    Rec2020
};

struct Rgb3 {
    double r = 0.0;
    double g = 0.0;
    double b = 0.0;
};

struct LiftGammaGain {
    std::array<double, 3> lift{0.0, 0.0, 0.0};
    std::array<double, 3> gamma{1.0, 1.0, 1.0};
    std::array<double, 3> gain{1.0, 1.0, 1.0};
    double offset = 0.0;
};

[[nodiscard]] inline double srgb_to_linear(double c) noexcept {
    if (!std::isfinite(c)) {
        return 0.0;
    }
    const double ac = std::abs(c);
    const double lin = (ac <= 0.04045)
        ? (ac / 12.92)
        : std::pow((ac + 0.055) / 1.055, 2.4);
    return (c < 0.0) ? -lin : lin;
}

[[nodiscard]] inline double linear_to_srgb(double c) noexcept {
    if (!std::isfinite(c)) {
        return 0.0;
    }
    const double ac = std::abs(c);
    const double enc = (ac <= 0.0031308)
        ? (12.92 * ac)
        : (1.055 * std::pow(ac, 1.0 / 2.4) - 0.055);
    return (c < 0.0) ? -enc : enc;
}

[[nodiscard]] inline double rec709_to_linear(double c) noexcept {
    if (!std::isfinite(c)) {
        return 0.0;
    }
    const double ac = std::abs(c);
    const double lin = (ac < 0.081)
        ? (ac / 4.5)
        : std::pow((ac + 0.099) / 1.099, 1.0 / 0.45);
    return (c < 0.0) ? -lin : lin;
}

[[nodiscard]] inline double linear_to_rec709(double c) noexcept {
    if (!std::isfinite(c)) {
        return 0.0;
    }
    const double ac = std::abs(c);
    const double enc = (ac < 0.018)
        ? (4.5 * ac)
        : (1.099 * std::pow(ac, 0.45) - 0.099);
    return (c < 0.0) ? -enc : enc;
}

[[nodiscard]] inline double rec2020_to_linear(double c) noexcept {
    if (!std::isfinite(c)) {
        return 0.0;
    }
    constexpr double kAlpha = 1.09929682680944;
    constexpr double kBeta = 0.018053968510807;
    constexpr double kBetaOetf = 4.5 * kBeta;
    const double ac = std::abs(c);
    const double lin = (ac < kBetaOetf)
        ? (ac / 4.5)
        : std::pow((ac + (kAlpha - 1.0)) / kAlpha, 1.0 / 0.45);
    return (c < 0.0) ? -lin : lin;
}

[[nodiscard]] inline double linear_to_rec2020(double c) noexcept {
    if (!std::isfinite(c)) {
        return 0.0;
    }
    constexpr double kAlpha = 1.09929682680944;
    constexpr double kBeta = 0.018053968510807;
    const double ac = std::abs(c);
    const double enc = (ac < kBeta)
        ? (4.5 * ac)
        : (kAlpha * std::pow(ac, 0.45) - (kAlpha - 1.0));
    return (c < 0.0) ? -enc : enc;
}

[[nodiscard]] inline double to_linear(double c, TransferFunction tf) noexcept {
    switch (tf) {
        case TransferFunction::Linear:
            return std::isfinite(c) ? c : 0.0;
        case TransferFunction::Srgb:
            return srgb_to_linear(c);
        case TransferFunction::Rec709:
            return rec709_to_linear(c);
        case TransferFunction::Rec2020:
            return rec2020_to_linear(c);
    }
    return c;
}

[[nodiscard]] inline double from_linear(double c, TransferFunction tf) noexcept {
    switch (tf) {
        case TransferFunction::Linear:
            return std::isfinite(c) ? c : 0.0;
        case TransferFunction::Srgb:
            return linear_to_srgb(c);
        case TransferFunction::Rec709:
            return linear_to_rec709(c);
        case TransferFunction::Rec2020:
            return linear_to_rec2020(c);
    }
    return c;
}

[[nodiscard]] inline Rgb3 rec709_linear_to_rec2020_linear(const Rgb3& in) noexcept {
    // ITU-R BT.2087 / standard chromaticity transformation (D65 white point)
    return Rgb3{
        0.627404 * in.r + 0.329283 * in.g + 0.043313 * in.b,
        0.069097 * in.r + 0.919540 * in.g + 0.011362 * in.b,
        0.016391 * in.r + 0.088013 * in.g + 0.895595 * in.b
    };
}

[[nodiscard]] inline Rgb3 rec2020_linear_to_rec709_linear(const Rgb3& in) noexcept {
    return Rgb3{
        1.660491 * in.r - 0.587641 * in.g - 0.072850 * in.b,
        -0.124550 * in.r + 1.132900 * in.g - 0.008349 * in.b,
        -0.018151 * in.r - 0.100579 * in.g + 1.118730 * in.b
    };
}

[[nodiscard]] inline double luma_rec709(const Rgb3& rgb) noexcept {
    return 0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b;
}

[[nodiscard]] inline double luma_rec2020(const Rgb3& rgb) noexcept {
    return 0.2627 * rgb.r + 0.6780 * rgb.g + 0.0593 * rgb.b;
}

[[nodiscard]] inline double apply_highlight_rolloff(
    double x,
    double knee = 0.75,
    double ceiling = 1.0,
    double softness = 1.0) noexcept {
    if (!std::isfinite(x)) {
        return 0.0;
    }
    const double ceil_v = std::clamp(std::isfinite(ceiling) ? ceiling : 1.0, 0.25, 16.0);
    const double knee_v = std::clamp(std::isfinite(knee) ? knee : 0.75, 0.05, ceil_v - 1.0e-4);
    if (x <= knee_v) {
        return std::max(0.0, x);
    }
    const double headroom = ceil_v - knee_v;
    const double soft = std::clamp(std::isfinite(softness) ? softness : 1.0, 0.25, 4.0);
    const double d = (x - knee_v) / headroom;
    // Smooth shoulder: asymptotic to ceiling as x -> +inf, monotone C1-continuous at knee for soft=1.
    const double compressed = std::tanh(d * soft);
    return knee_v + headroom * compressed;
}

[[nodiscard]] inline Rgb3 apply_highlight_rolloff_rgb(
    const Rgb3& rgb,
    double knee = 0.75,
    double ceiling = 1.0,
    double softness = 1.0,
    bool preserve_hue = true) noexcept {
    const double ceil_v = std::clamp(std::isfinite(ceiling) ? ceiling : 1.0, 0.1, 100.0);
    const double knee_v = std::clamp(std::isfinite(knee) ? knee : 0.75, 0.0, ceil_v - 1.0e-4);
    const double r_v = std::isfinite(rgb.r) ? std::max(0.0, rgb.r) : 0.0;
    const double g_v = std::isfinite(rgb.g) ? std::max(0.0, rgb.g) : 0.0;
    const double b_v = std::isfinite(rgb.b) ? std::max(0.0, rgb.b) : 0.0;
    if (!preserve_hue) {
        return Rgb3{
            apply_highlight_rolloff(r_v, knee_v, ceil_v, softness),
            apply_highlight_rolloff(g_v, knee_v, ceil_v, softness),
            apply_highlight_rolloff(b_v, knee_v, ceil_v, softness)
        };
    }
    const double max_ch = std::max({r_v, g_v, b_v});
    if (max_ch <= knee_v || max_ch <= 1.0e-9) {
        return Rgb3{r_v, g_v, b_v};
    }
    const double mapped_max = apply_highlight_rolloff(max_ch, knee_v, ceil_v, softness);
    const double scale = mapped_max / max_ch;
    return Rgb3{
        std::max(0.0, r_v * scale),
        std::max(0.0, g_v * scale),
        std::max(0.0, b_v * scale)
    };
}

[[nodiscard]] inline double grade_channel_lgg(
    double x,
    double lift,
    double gamma,
    double gain,
    double offset = 0.0) noexcept {
    const double xc = std::isfinite(x) ? x : 0.0;
    const double l = std::clamp(std::isfinite(lift) ? lift : 0.0, -0.5, 0.5);
    const double g_gain = std::clamp(std::isfinite(gain) ? gain : 1.0, 0.0, 8.0);
    const double g_gamma = std::clamp(std::isfinite(gamma) ? gamma : 1.0, 0.1, 4.0);
    const double off = std::clamp(std::isfinite(offset) ? offset : 0.0, -0.5, 0.5);

    // Lift anchors shadows, gain scales highlights, gamma shapes midtone power curve.
    const double lifted = xc * g_gain + l * (1.0 - xc) + off;
    if (!std::isfinite(lifted) || lifted <= 0.0) {
        return 0.0;
    }
    return std::pow(lifted, 1.0 / g_gamma);
}

[[nodiscard]] inline Rgb3 apply_lift_gamma_gain(
    const Rgb3& rgb,
    const LiftGammaGain& grade) noexcept {
    return Rgb3{
        grade_channel_lgg(rgb.r, grade.lift[0], grade.gamma[0], grade.gain[0], grade.offset),
        grade_channel_lgg(rgb.g, grade.lift[1], grade.gamma[1], grade.gain[1], grade.offset),
        grade_channel_lgg(rgb.b, grade.lift[2], grade.gamma[2], grade.gain[2], grade.offset)
    };
}

inline bool apply_grade_rgba8(
    std::uint8_t* rgba,
    std::size_t pixel_count,
    const LiftGammaGain& grade,
    TransferFunction tf = TransferFunction::Srgb,
    double rolloff_knee = 0.85,
    double rolloff_softness = 1.0) noexcept {
    if (rgba == nullptr || pixel_count == 0) {
        return false;
    }
    constexpr double kInv255 = 1.0 / 255.0;
    for (std::size_t i = 0; i < pixel_count; ++i) {
        const std::size_t off = i * 4;
        Rgb3 lin{
            to_linear(static_cast<double>(rgba[off + 0]) * kInv255, tf),
            to_linear(static_cast<double>(rgba[off + 1]) * kInv255, tf),
            to_linear(static_cast<double>(rgba[off + 2]) * kInv255, tf)
        };
        lin = apply_lift_gamma_gain(lin, grade);
        lin = apply_highlight_rolloff_rgb(lin, rolloff_knee, 1.0, rolloff_softness, true);

        const auto to_u8 = [&](double v) noexcept -> std::uint8_t {
            const double enc = std::clamp(from_linear(v, tf), 0.0, 1.0);
            const long rounded = std::lround(enc * 255.0);
            return static_cast<std::uint8_t>(std::clamp(rounded, 0L, 255L));
        };
        rgba[off + 0] = to_u8(lin.r);
        rgba[off + 1] = to_u8(lin.g);
        rgba[off + 2] = to_u8(lin.b);
    }
    return true;
}

}  // namespace tdocut::color

#endif  // TDOCUT_COLOR_SPACES_HPP
