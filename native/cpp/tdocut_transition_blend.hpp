#ifndef TDOCUT_TRANSITION_BLEND_HPP
#define TDOCUT_TRANSITION_BLEND_HPP

#include <algorithm>
#include <cmath>
#include <cstddef>
#include <cstdint>

namespace tdocut::transition {

enum class TransitionKind {
    Crossfade,
    AdditiveFlash,
    WipeHorizontal,
    WipeVertical,
    RadialIris,
    ZoomBlurMix
};

struct RgbaF {
    float r = 0.0F;
    float g = 0.0F;
    float b = 0.0F;
    float a = 1.0F;
};

struct TransitionParams {
    TransitionKind kind = TransitionKind::Crossfade;
    double progress = 0.5;
    double softness = 0.08;
    double flash_intensity = 1.25;
    double zoom_strength = 0.35;
    int zoom_samples = 8;
    double center_x = 0.5;
    double center_y = 0.5;
    bool reverse = false;
};

namespace detail {

[[nodiscard]] inline float clamp01_f(double v) noexcept {
    if (!std::isfinite(v)) {
        return 0.0F;
    }
    return static_cast<float>(std::clamp(v, 0.0, 1.0));
}

[[nodiscard]] inline double smoothstep(double edge0, double edge1, double x) noexcept {
    if (edge1 <= edge0) {
        return (x >= edge1) ? 1.0 : 0.0;
    }
    const double t = std::clamp(std::isfinite(x) ? ((x - edge0) / (edge1 - edge0)) : 0.0, 0.0, 1.0);
    return t * t * (3.0 - 2.0 * t);
}

[[nodiscard]] inline std::uint8_t float_to_u8(float v) noexcept {
    const float c = std::isfinite(v) ? std::clamp(v, 0.0F, 1.0F) : 0.0F;
    const long rounded = std::lround(static_cast<double>(c) * 255.0);
    return static_cast<std::uint8_t>(std::clamp(rounded, 0L, 255L));
}

[[nodiscard]] inline RgbaF read_u8_pixel(const std::uint8_t* buf, std::size_t off) noexcept {
    constexpr float kInv255 = 1.0F / 255.0F;
    return RgbaF{
        static_cast<float>(buf[off + 0]) * kInv255,
        static_cast<float>(buf[off + 1]) * kInv255,
        static_cast<float>(buf[off + 2]) * kInv255,
        static_cast<float>(buf[off + 3]) * kInv255
    };
}

inline void write_u8_pixel(std::uint8_t* buf, std::size_t off, const RgbaF& px) noexcept {
    buf[off + 0] = float_to_u8(px.r);
    buf[off + 1] = float_to_u8(px.g);
    buf[off + 2] = float_to_u8(px.b);
    buf[off + 3] = float_to_u8(px.a);
}

[[nodiscard]] inline RgbaF sample_bilinear_u8(
    const std::uint8_t* src,
    int width,
    int height,
    double nx,
    double ny) noexcept {
    const double fx = std::clamp(std::isfinite(nx) ? nx : 0.0, 0.0, 1.0) * static_cast<double>(width - 1);
    const double fy = std::clamp(std::isfinite(ny) ? ny : 0.0, 0.0, 1.0) * static_cast<double>(height - 1);
    const int x0 = std::min(static_cast<int>(std::floor(fx)), width - 1);
    const int y0 = std::min(static_cast<int>(std::floor(fy)), height - 1);
    const int x1 = std::min(x0 + 1, width - 1);
    const int y1 = std::min(y0 + 1, height - 1);
    const float tx = static_cast<float>(fx - static_cast<double>(x0));
    const float ty = static_cast<float>(fy - static_cast<double>(y0));

    const auto at = [&](int px, int py) noexcept -> RgbaF {
        const std::size_t off = (static_cast<std::size_t>(py) * static_cast<std::size_t>(width) +
                                 static_cast<std::size_t>(px)) * 4;
        return read_u8_pixel(src, off);
    };

    const RgbaF c00 = at(x0, y0);
    const RgbaF c10 = at(x1, y0);
    const RgbaF c01 = at(x0, y1);
    const RgbaF c11 = at(x1, y1);

    const auto lerp = [](float a, float b, float t) noexcept -> float {
        return a + (b - a) * t;
    };
    const auto bilerp = [&](float v00, float v10, float v01, float v11) noexcept -> float {
        return lerp(lerp(v00, v10, tx), lerp(v01, v11, tx), ty);
    };

    return RgbaF{
        bilerp(c00.r, c10.r, c01.r, c11.r),
        bilerp(c00.g, c10.g, c01.g, c11.g),
        bilerp(c00.b, c10.b, c01.b, c11.b),
        bilerp(c00.a, c10.a, c01.a, c11.a)
    };
}

[[nodiscard]] inline RgbaF sample_bilinear_f32(
    const float* src,
    int width,
    int height,
    double nx,
    double ny) noexcept {
    const double fx = std::clamp(std::isfinite(nx) ? nx : 0.0, 0.0, 1.0) * static_cast<double>(width - 1);
    const double fy = std::clamp(std::isfinite(ny) ? ny : 0.0, 0.0, 1.0) * static_cast<double>(height - 1);
    const int x0 = std::min(static_cast<int>(std::floor(fx)), width - 1);
    const int y0 = std::min(static_cast<int>(std::floor(fy)), height - 1);
    const int x1 = std::min(x0 + 1, width - 1);
    const int y1 = std::min(y0 + 1, height - 1);
    const float tx = static_cast<float>(fx - static_cast<double>(x0));
    const float ty = static_cast<float>(fy - static_cast<double>(y0));

    const auto at = [&](int px, int py) noexcept -> RgbaF {
        const std::size_t off = (static_cast<std::size_t>(py) * static_cast<std::size_t>(width) +
                                 static_cast<std::size_t>(px)) * 4;
        return RgbaF{src[off + 0], src[off + 1], src[off + 2], src[off + 3]};
    };

    const RgbaF c00 = at(x0, y0);
    const RgbaF c10 = at(x1, y0);
    const RgbaF c01 = at(x0, y1);
    const RgbaF c11 = at(x1, y1);

    const auto lerp = [](float a, float b, float t) noexcept -> float {
        return a + (b - a) * t;
    };
    const auto bilerp = [&](float v00, float v10, float v01, float v11) noexcept -> float {
        return lerp(lerp(v00, v10, tx), lerp(v01, v11, tx), ty);
    };

    return RgbaF{
        bilerp(c00.r, c10.r, c01.r, c11.r),
        bilerp(c00.g, c10.g, c01.g, c11.g),
        bilerp(c00.b, c10.b, c01.b, c11.b),
        bilerp(c00.a, c10.a, c01.a, c11.a)
    };
}

}  // namespace detail

[[nodiscard]] inline RgbaF blend_crossfade_f32(
    const RgbaF& a,
    const RgbaF& b,
    float mix_b) noexcept {
    const float t = detail::clamp01_f(static_cast<double>(mix_b));
    const float ar = std::isfinite(a.r) ? a.r : 0.0F;
    const float ag = std::isfinite(a.g) ? a.g : 0.0F;
    const float ab = std::isfinite(a.b) ? a.b : 0.0F;
    const float aa = std::isfinite(a.a) ? a.a : 0.0F;
    const float br = std::isfinite(b.r) ? b.r : 0.0F;
    const float bg = std::isfinite(b.g) ? b.g : 0.0F;
    const float bb = std::isfinite(b.b) ? b.b : 0.0F;
    const float ba = std::isfinite(b.a) ? b.a : 0.0F;
    return RgbaF{
        ar + (br - ar) * t,
        ag + (bg - ag) * t,
        ab + (bb - ab) * t,
        aa + (ba - aa) * t
    };
}

[[nodiscard]] inline RgbaF blend_additive_flash_f32(
    const RgbaF& a,
    const RgbaF& b,
    float progress,
    float flash_intensity = 1.25F) noexcept {
    constexpr double kPi = 3.14159265358979323846;
    const float t = detail::clamp01_f(static_cast<double>(progress));
    const float intensity = std::clamp(std::isfinite(flash_intensity) ? flash_intensity : 1.0F, 0.0F, 4.0F);
    const float flash = static_cast<float>(std::sin(kPi * static_cast<double>(t))) * intensity;
    const RgbaF base = blend_crossfade_f32(a, b, t);
    return RgbaF{
        std::clamp(base.r + flash, 0.0F, 1.0F),
        std::clamp(base.g + flash, 0.0F, 1.0F),
        std::clamp(base.b + flash, 0.0F, 1.0F),
        base.a
    };
}

[[nodiscard]] inline float eval_wipe_mix(
    double coord_0_to_1,
    double progress,
    double softness,
    bool reverse) noexcept {
    const double t = std::clamp(std::isfinite(progress) ? progress : 0.0, 0.0, 1.0);
    const double soft = std::clamp(std::isfinite(softness) ? softness : 0.08, 1.0e-4, 1.0);
    const double c = reverse ? (1.0 - std::clamp(coord_0_to_1, 0.0, 1.0))
                             : std::clamp(coord_0_to_1, 0.0, 1.0);
    const double edge = t * (1.0 + soft) - soft * 0.5;
    // 1.0 means show B (inside wiped region), 0.0 means show A.
    return static_cast<float>(1.0 - detail::smoothstep(edge - soft * 0.5, edge + soft * 0.5, c));
}

[[nodiscard]] inline float eval_radial_iris_mix(
    double nx,
    double ny,
    double center_x,
    double center_y,
    double progress,
    double softness,
    bool reverse) noexcept {
    const double cx = std::clamp(std::isfinite(center_x) ? center_x : 0.5, 0.0, 1.0);
    const double cy = std::clamp(std::isfinite(center_y) ? center_y : 0.5, 0.0, 1.0);
    const double dx = nx - cx;
    const double dy = ny - cy;
    const double dist = std::hypot(dx, dy);
    const double max_r = std::max(
        std::max(std::hypot(cx, cy), std::hypot(1.0 - cx, cy)),
        std::max(std::hypot(cx, 1.0 - cy), std::hypot(1.0 - cx, 1.0 - cy)));
    const double norm_r = (max_r > 1.0e-9) ? (dist / max_r) : 0.0;
    const double t = std::clamp(std::isfinite(progress) ? progress : 0.0, 0.0, 1.0);
    const double soft = std::clamp(std::isfinite(softness) ? softness : 0.08, 1.0e-4, 1.0);
    const double radius = (reverse ? (1.0 - t) : t) * (1.0 + soft) - soft * 0.5;
    const double inside = 1.0 - detail::smoothstep(radius - soft * 0.5, radius + soft * 0.5, norm_r);
    return static_cast<float>(reverse ? (1.0 - inside) : inside);
}

namespace detail {

template <typename SamplerA, typename SamplerB>
inline RgbaF eval_zoom_blur_pixel(
    SamplerA&& sample_a,
    SamplerB&& sample_b,
    double nx,
    double ny,
    const TransitionParams& params) noexcept {
    const double t = std::clamp(std::isfinite(params.progress) ? params.progress : 0.0, 0.0, 1.0);
    const double cx = std::clamp(std::isfinite(params.center_x) ? params.center_x : 0.5, 0.0, 1.0);
    const double cy = std::clamp(std::isfinite(params.center_y) ? params.center_y : 0.5, 0.0, 1.0);
    const double strength = std::clamp(std::isfinite(params.zoom_strength) ? params.zoom_strength : 0.35, 0.0, 0.9);
    const int taps = std::clamp(params.zoom_samples, 1, 24);

    // Bell-shaped blur intensity peaks at t = 0.5 and vanishes at endpoints t = 0 and t = 1.
    const double envelope = 4.0 * t * (1.0 - t);
    const double blur_amount = strength * envelope;

    if (blur_amount <= 1.0e-6 || taps == 1) {
        return blend_crossfade_f32(sample_a(nx, ny), sample_b(nx, ny), static_cast<float>(t));
    }

    RgbaF acc_a{0.0F, 0.0F, 0.0F, 0.0F};
    RgbaF acc_b{0.0F, 0.0F, 0.0F, 0.0F};
    const double inv_taps = 1.0 / static_cast<double>(taps);
    const double dx = nx - cx;
    const double dy = ny - cy;

    for (int s = 0; s < taps; ++s) {
        const double frac = static_cast<double>(s) * inv_taps;
        const double scale_a = 1.0 - blur_amount * frac;
        const double scale_b = 1.0 + blur_amount * frac * 0.65;
        const RgbaF pa = sample_a(cx + dx * scale_a, cy + dy * scale_a);
        const RgbaF pb = sample_b(cx + dx * scale_b, cy + dy * scale_b);
        acc_a.r += pa.r;
        acc_a.g += pa.g;
        acc_a.b += pa.b;
        acc_a.a += pa.a;
        acc_b.r += pb.r;
        acc_b.g += pb.g;
        acc_b.b += pb.b;
        acc_b.a += pb.a;
    }

    const float inv_f = static_cast<float>(inv_taps);
    acc_a.r *= inv_f;
    acc_a.g *= inv_f;
    acc_a.b *= inv_f;
    acc_a.a *= inv_f;
    acc_b.r *= inv_f;
    acc_b.g *= inv_f;
    acc_b.b *= inv_f;
    acc_b.a *= inv_f;

    return blend_crossfade_f32(acc_a, acc_b, static_cast<float>(t));
}

}  // namespace detail

inline bool apply_transition_rgba8(
    const std::uint8_t* src_a,
    const std::uint8_t* src_b,
    std::uint8_t* dst,
    int width,
    int height,
    const TransitionParams& params) noexcept {
    if (src_a == nullptr || src_b == nullptr || dst == nullptr || width <= 0 || height <= 0) {
        return false;
    }

    const double t = std::clamp(std::isfinite(params.progress) ? params.progress : 0.0, 0.0, 1.0);
    const double inv_w = (width > 1) ? 1.0 / static_cast<double>(width - 1) : 1.0;
    const double inv_h = (height > 1) ? 1.0 / static_cast<double>(height - 1) : 1.0;

    for (int y = 0; y < height; ++y) {
        const double ny = static_cast<double>(y) * inv_h;
        for (int x = 0; x < width; ++x) {
            const double nx = static_cast<double>(x) * inv_w;
            const std::size_t off = (static_cast<std::size_t>(y) * static_cast<std::size_t>(width) +
                                     static_cast<std::size_t>(x)) * 4;
            const RgbaF pa = detail::read_u8_pixel(src_a, off);
            const RgbaF pb = detail::read_u8_pixel(src_b, off);
            RgbaF out{};

            switch (params.kind) {
                case TransitionKind::Crossfade:
                    out = blend_crossfade_f32(pa, pb, static_cast<float>(t));
                    break;
                case TransitionKind::AdditiveFlash:
                    out = blend_additive_flash_f32(
                        pa, pb, static_cast<float>(t), static_cast<float>(params.flash_intensity));
                    break;
                case TransitionKind::WipeHorizontal: {
                    const float m = eval_wipe_mix(nx, t, params.softness, params.reverse);
                    out = blend_crossfade_f32(pa, pb, m);
                    break;
                }
                case TransitionKind::WipeVertical: {
                    const float m = eval_wipe_mix(ny, t, params.softness, params.reverse);
                    out = blend_crossfade_f32(pa, pb, m);
                    break;
                }
                case TransitionKind::RadialIris: {
                    const float m = eval_radial_iris_mix(
                        nx, ny, params.center_x, params.center_y, t, params.softness, params.reverse);
                    out = blend_crossfade_f32(pa, pb, m);
                    break;
                }
                case TransitionKind::ZoomBlurMix: {
                    out = detail::eval_zoom_blur_pixel(
                        [&](double sx, double sy) noexcept {
                            return detail::sample_bilinear_u8(src_a, width, height, sx, sy);
                        },
                        [&](double sx, double sy) noexcept {
                            return detail::sample_bilinear_u8(src_b, width, height, sx, sy);
                        },
                        nx,
                        ny,
                        params);
                    break;
                }
            }
            detail::write_u8_pixel(dst, off, out);
        }
    }
    return true;
}

inline bool apply_transition_f32(
    const float* src_a,
    const float* src_b,
    float* dst,
    int width,
    int height,
    const TransitionParams& params) noexcept {
    if (src_a == nullptr || src_b == nullptr || dst == nullptr || width <= 0 || height <= 0) {
        return false;
    }

    const double t = std::clamp(std::isfinite(params.progress) ? params.progress : 0.0, 0.0, 1.0);
    const double inv_w = (width > 1) ? 1.0 / static_cast<double>(width - 1) : 1.0;
    const double inv_h = (height > 1) ? 1.0 / static_cast<double>(height - 1) : 1.0;

    for (int y = 0; y < height; ++y) {
        const double ny = static_cast<double>(y) * inv_h;
        for (int x = 0; x < width; ++x) {
            const double nx = static_cast<double>(x) * inv_w;
            const std::size_t off = (static_cast<std::size_t>(y) * static_cast<std::size_t>(width) +
                                     static_cast<std::size_t>(x)) * 4;
            const RgbaF pa{src_a[off + 0], src_a[off + 1], src_a[off + 2], src_a[off + 3]};
            const RgbaF pb{src_b[off + 0], src_b[off + 1], src_b[off + 2], src_b[off + 3]};
            RgbaF out{};

            switch (params.kind) {
                case TransitionKind::Crossfade:
                    out = blend_crossfade_f32(pa, pb, static_cast<float>(t));
                    break;
                case TransitionKind::AdditiveFlash:
                    out = blend_additive_flash_f32(
                        pa, pb, static_cast<float>(t), static_cast<float>(params.flash_intensity));
                    break;
                case TransitionKind::WipeHorizontal: {
                    const float m = eval_wipe_mix(nx, t, params.softness, params.reverse);
                    out = blend_crossfade_f32(pa, pb, m);
                    break;
                }
                case TransitionKind::WipeVertical: {
                    const float m = eval_wipe_mix(ny, t, params.softness, params.reverse);
                    out = blend_crossfade_f32(pa, pb, m);
                    break;
                }
                case TransitionKind::RadialIris: {
                    const float m = eval_radial_iris_mix(
                        nx, ny, params.center_x, params.center_y, t, params.softness, params.reverse);
                    out = blend_crossfade_f32(pa, pb, m);
                    break;
                }
                case TransitionKind::ZoomBlurMix: {
                    out = detail::eval_zoom_blur_pixel(
                        [&](double sx, double sy) noexcept {
                            return detail::sample_bilinear_f32(src_a, width, height, sx, sy);
                        },
                        [&](double sx, double sy) noexcept {
                            return detail::sample_bilinear_f32(src_b, width, height, sx, sy);
                        },
                        nx,
                        ny,
                        params);
                    break;
                }
            }

            dst[off + 0] = detail::clamp01_f(static_cast<double>(out.r));
            dst[off + 1] = detail::clamp01_f(static_cast<double>(out.g));
            dst[off + 2] = detail::clamp01_f(static_cast<double>(out.b));
            dst[off + 3] = detail::clamp01_f(static_cast<double>(out.a));
        }
    }
    return true;
}

}  // namespace tdocut::transition

#endif  // TDOCUT_TRANSITION_BLEND_HPP
