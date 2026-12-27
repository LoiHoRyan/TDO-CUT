#ifndef TDOCUT_VFX_COMPOSITE_HPP
#define TDOCUT_VFX_COMPOSITE_HPP

#include <algorithm>
#include <cmath>
#include <cstddef>
#include <cstdint>

namespace tdocut::vfx {

inline uint8_t clamp_byte(double value) {
  if (!std::isfinite(value)) return 0;
  return static_cast<uint8_t>(std::lround(std::clamp(value, 0.0, 255.0)));
}

inline double smoothstep(double edge0, double edge1, double x) {
  if (edge1 <= edge0) return x >= edge1 ? 1.0 : 0.0;
  const double t = std::clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}

/**
 * Extracts transparent alpha from black-backed 3D VFX frames while un-premultiplying RGB
 * cleanly and applying optional radial vignette edge feathering so overlays blend over video
 * without opaque black rectangles or clipped square borders.
 */
inline bool unblacken_rgba(
    uint8_t* rgba,
    int32_t width,
    int32_t height,
    double luma_threshold,
    double radial_feather) {
  if (!rgba || width <= 0 || height <= 0) return false;
  const double lo = std::clamp(std::isfinite(luma_threshold) ? luma_threshold : 0.012, 0.0, 0.5);
  const double hi = std::max(lo + 0.04, 0.19);
  const double feather_mix = std::clamp(std::isfinite(radial_feather) ? radial_feather : 0.0, 0.0, 1.0);

  const double w = static_cast<double>(width);
  const double h = static_cast<double>(height);

  for (int32_t y = 0; y < height; ++y) {
    const double v = (static_cast<double>(y) + 0.5) / h;
    const double edge_y = smoothstep(0.0, 0.045, std::min(v, 1.0 - v));
    for (int32_t x = 0; x < width; ++x) {
      const double u = (static_cast<double>(x) + 0.5) / w;
      const double edge_x = smoothstep(0.0, 0.045, std::min(u, 1.0 - u));
      double edge_mask = edge_x * edge_y;

      if (feather_mix > 0.0) {
        const double dx = (u - 0.5) * 2.0;
        const double dy = (v - 0.5) * 2.0;
        const double rad_dist = std::sqrt(dx * dx + dy * dy);
        const double rad_mask = 1.0 - smoothstep(0.68, 0.99, rad_dist);
        edge_mask *= (1.0 - feather_mix) + feather_mix * rad_mask;
      }

      const std::size_t p = (static_cast<std::size_t>(y) * static_cast<std::size_t>(width) + static_cast<std::size_t>(x)) * 4;
      const double r = static_cast<double>(rgba[p]) / 255.0;
      const double g = static_cast<double>(rgba[p + 1]) / 255.0;
      const double b = static_cast<double>(rgba[p + 2]) / 255.0;
      const double lum = std::max(r, std::max(g, b));

      const double key_alpha = smoothstep(lo, hi, lum);
      const double out_a = std::clamp(key_alpha * edge_mask, 0.0, 1.0);

      if (out_a <= 0.0015) {
        rgba[p] = 0;
        rgba[p + 1] = 0;
        rgba[p + 2] = 0;
        rgba[p + 3] = 0;
      } else {
        const double denom = std::max(out_a, 0.0015);
        rgba[p] = clamp_byte((r / denom) * 255.0);
        rgba[p + 1] = clamp_byte((g / denom) * 255.0);
        rgba[p + 2] = clamp_byte((b / denom) * 255.0);
        rgba[p + 3] = clamp_byte(out_a * 255.0);
      }
    }
  }
  return true;
}

/**
 * Composites `src_rgba` over `dst_rgba` in-place using Porter-Duff Screen blending
 * weighted by source alpha and layer opacity (`1 - (1 - dst) * (1 - src)`).
 */
inline bool composite_screen_rgba(
    uint8_t* dst_rgba,
    const uint8_t* src_rgba,
    int32_t width,
    int32_t height,
    double opacity) {
  if (!dst_rgba || !src_rgba || width <= 0 || height <= 0) return false;
  const double op = std::clamp(std::isfinite(opacity) ? opacity : 1.0, 0.0, 1.0);
  if (op <= 0.0) return true;

  const std::size_t total = static_cast<std::size_t>(width) * static_cast<std::size_t>(height);
  for (std::size_t i = 0; i < total; ++i) {
    const std::size_t p = i * 4;
    const double src_a = (static_cast<double>(src_rgba[p + 3]) / 255.0) * op;
    if (src_a <= 0.001) continue;

    const double dst_a = static_cast<double>(dst_rgba[p + 3]) / 255.0;
    const double out_a = src_a + dst_a * (1.0 - src_a);
    for (std::size_t ch = 0; ch < 3; ++ch) {
      const double d = static_cast<double>(dst_rgba[p + ch]) / 255.0;
      const double s = static_cast<double>(src_rgba[p + ch]) / 255.0;
      const double screened = 1.0 - (1.0 - d) * (1.0 - s);
      const double blended = d * (1.0 - src_a) + screened * src_a;
      dst_rgba[p + ch] = clamp_byte(blended * 255.0);
    }
    dst_rgba[p + 3] = clamp_byte(out_a * 255.0);
  }
  return true;
}

}  // namespace tdocut::vfx

#endif  // TDOCUT_VFX_COMPOSITE_HPP
