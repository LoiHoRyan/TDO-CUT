#ifndef TDOCUT_VIDEO_SCOPES_HPP
#define TDOCUT_VIDEO_SCOPES_HPP

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <vector>

namespace tdocut::scopes {

struct VideoScopeSummary {
  int32_t valid = 0;
  int32_t pixel_count = 0;
  double mean_luma = 0.0;
  double mean_r = 0.0;
  double mean_g = 0.0;
  double mean_b = 0.0;
  double p5_luma = 0.0;
  double p50_luma = 0.0;
  double p95_luma = 0.0;
  double clipped_white_pct = 0.0;
  double crushed_black_pct = 0.0;
  double broadcast_legal_pct = 0.0;
};

struct RgbaHistograms {
  std::array<uint32_t, 256> red{};
  std::array<uint32_t, 256> green{};
  std::array<uint32_t, 256> blue{};
  std::array<uint32_t, 256> luma{};
  VideoScopeSummary summary{};
};

struct ParadeColumn {
  uint8_t r_min = 255;
  uint8_t r_max = 0;
  double r_avg = 0.0;
  uint8_t g_min = 255;
  uint8_t g_max = 0;
  double g_avg = 0.0;
  uint8_t b_min = 255;
  uint8_t b_max = 0;
  double b_avg = 0.0;
  double luma_avg = 0.0;
};

[[nodiscard]] inline uint8_t rec709_luma_u8(uint8_t r, uint8_t g, uint8_t b) noexcept {
  const double y = 0.2126 * static_cast<double>(r) +
                   0.7152 * static_cast<double>(g) +
                   0.0722 * static_cast<double>(b);
  return static_cast<uint8_t>(std::clamp(std::lround(y), 0L, 255L));
}

[[nodiscard]] inline double percentile_from_hist(
    const std::array<uint32_t, 256>& hist,
    int32_t total_pixels,
    double pct) noexcept {
  if (total_pixels <= 0 || !std::isfinite(pct)) {
    return 0.0;
  }
  const double clamped_pct = std::clamp(pct, 0.0, 1.0);
  const double target = clamped_pct * static_cast<double>(total_pixels - 1);
  uint64_t cumulative = 0;
  for (int32_t bin = 0; bin < 256; ++bin) {
    cumulative += hist[static_cast<std::size_t>(bin)];
    if (static_cast<double>(cumulative) > target) {
      return static_cast<double>(bin);
    }
  }
  return 255.0;
}

[[nodiscard]] inline RgbaHistograms analyze_rgba_scopes(
    const uint8_t* rgba,
    int32_t width,
    int32_t height) {
  RgbaHistograms out{};
  if (!rgba || width <= 0 || height <= 0) {
    return out;
  }
  const int64_t total64 = static_cast<int64_t>(width) * static_cast<int64_t>(height);
  if (total64 <= 0 || total64 > 67108864LL) {
    return out;
  }
  const int32_t total = static_cast<int32_t>(total64);

  uint64_t sum_r = 0;
  uint64_t sum_g = 0;
  uint64_t sum_b = 0;
  uint64_t sum_y = 0;
  int32_t clipped_white = 0;
  int32_t crushed_black = 0;
  int32_t legal_count = 0;

  for (int32_t i = 0; i < total; ++i) {
    const std::size_t off = static_cast<std::size_t>(i) * 4;
    const uint8_t r = rgba[off];
    const uint8_t g = rgba[off + 1];
    const uint8_t b = rgba[off + 2];
    const uint8_t y = rec709_luma_u8(r, g, b);

    out.red[r]++;
    out.green[g]++;
    out.blue[b]++;
    out.luma[y]++;

    sum_r += r;
    sum_g += g;
    sum_b += b;
    sum_y += y;

    if (r >= 250 || g >= 250 || b >= 250 || y >= 250) {
      clipped_white++;
    }
    if (y <= 10) {
      crushed_black++;
    }
    if (y >= 16 && y <= 235 &&
        r >= 16 && r <= 235 &&
        g >= 16 && g <= 235 &&
        b >= 16 && b <= 235) {
      legal_count++;
    }
  }

  const double inv_n = 100.0 / static_cast<double>(total);
  out.summary.valid = 1;
  out.summary.pixel_count = total;
  out.summary.mean_r = static_cast<double>(sum_r) / static_cast<double>(total);
  out.summary.mean_g = static_cast<double>(sum_g) / static_cast<double>(total);
  out.summary.mean_b = static_cast<double>(sum_b) / static_cast<double>(total);
  out.summary.mean_luma = static_cast<double>(sum_y) / static_cast<double>(total);
  out.summary.p5_luma = percentile_from_hist(out.luma, total, 0.05);
  out.summary.p50_luma = percentile_from_hist(out.luma, total, 0.50);
  out.summary.p95_luma = percentile_from_hist(out.luma, total, 0.95);
  out.summary.clipped_white_pct = static_cast<double>(clipped_white) * inv_n;
  out.summary.crushed_black_pct = static_cast<double>(crushed_black) * inv_n;
  out.summary.broadcast_legal_pct = static_cast<double>(legal_count) * inv_n;
  return out;
}

[[nodiscard]] inline std::vector<ParadeColumn> compute_rgb_parade(
    const uint8_t* rgba,
    int32_t width,
    int32_t height,
    int32_t columns = 64) {
  std::vector<ParadeColumn> out;
  if (!rgba || width <= 0 || height <= 0 || columns <= 0) {
    return out;
  }
  const int64_t total64 = static_cast<int64_t>(width) * static_cast<int64_t>(height);
  if (total64 <= 0 || total64 > 67108864LL) {
    return out;
  }
  const int32_t cols = std::min(columns, width);
  out.resize(static_cast<std::size_t>(cols));

  for (int32_t c = 0; c < cols; ++c) {
    const int32_t x0 = static_cast<int32_t>((static_cast<int64_t>(c) * width) / cols);
    const int32_t x1 = std::max(x0 + 1, static_cast<int32_t>((static_cast<int64_t>(c + 1) * width) / cols));
    ParadeColumn col{};
    uint64_t sr = 0;
    uint64_t sg = 0;
    uint64_t sb = 0;
    uint64_t sy = 0;
    int64_t cnt = 0;

    for (int32_t y = 0; y < height; ++y) {
      for (int32_t x = x0; x < x1; ++x) {
        const std::size_t off = (static_cast<std::size_t>(y) * static_cast<std::size_t>(width) +
                                 static_cast<std::size_t>(x)) * 4;
        const uint8_t r = rgba[off];
        const uint8_t g = rgba[off + 1];
        const uint8_t b = rgba[off + 2];
        const uint8_t ly = rec709_luma_u8(r, g, b);
        col.r_min = std::min(col.r_min, r);
        col.r_max = std::max(col.r_max, r);
        col.g_min = std::min(col.g_min, g);
        col.g_max = std::max(col.g_max, g);
        col.b_min = std::min(col.b_min, b);
        col.b_max = std::max(col.b_max, b);
        sr += r;
        sg += g;
        sb += b;
        sy += ly;
        cnt++;
      }
    }
    if (cnt > 0) {
      const double inv = 1.0 / static_cast<double>(cnt);
      col.r_avg = static_cast<double>(sr) * inv;
      col.g_avg = static_cast<double>(sg) * inv;
      col.b_avg = static_cast<double>(sb) * inv;
      col.luma_avg = static_cast<double>(sy) * inv;
    }
    out[static_cast<std::size_t>(c)] = col;
  }
  return out;
}

}  // namespace tdocut::scopes

#endif  // TDOCUT_VIDEO_SCOPES_HPP
