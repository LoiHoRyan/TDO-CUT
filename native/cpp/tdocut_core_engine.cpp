#include "tdocut_core_engine.hpp"
#include "tdocut_video_scopes.hpp"
#include "tdocut_vfx_composite.hpp"

#include <algorithm>
#include <array>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <mutex>
#include <new>
#include <sstream>
#include <string>
#include <vector>

namespace {

struct EngineState {
  int32_t width = 1920;
  int32_t height = 1080;
  double fps = 30.0;
  double playhead_sec = 0.0;
  bool initialized = false;
};

EngineState g_state;
std::mutex g_state_mutex;

inline uint8_t ClampByte(double value) {
  if (!std::isfinite(value)) {
    return 0;
  }
  return static_cast<uint8_t>(std::clamp<long>(std::lround(value), 0L, 255L));
}

inline double Rec601Luma(uint8_t r, uint8_t g, uint8_t b) {
  return 0.299 * static_cast<double>(r) + 0.587 * static_cast<double>(g) +
         0.114 * static_cast<double>(b);
}

int32_t ApplyCubeLutRgbaWithDomain(
    uint8_t* rgba,
    int32_t width,
    int32_t height,
    const float* lut_rgb,
    int32_t lut_size,
    const std::array<double, 3>& domain_min,
    const std::array<double, 3>& domain_max,
    double intensity) {
  if (!rgba || !lut_rgb || width <= 0 || height <= 0 || lut_size < 2 || lut_size > 256 || !std::isfinite(intensity)) {
    return 0;
  }
  const double mix = std::clamp(intensity, 0.0, 1.0);
  if (mix <= 0.001) {
    return 1;
  }

  std::array<double, 3> inv_span{1.0, 1.0, 1.0};
  for (std::size_t ch = 0; ch < 3; ++ch) {
    const double span = domain_max[ch] - domain_min[ch];
    inv_span[ch] = (std::isfinite(span) && span > 1e-9) ? (1.0 / span) : 1.0;
  }

  const int32_t n = lut_size;
  const int32_t n_max = n - 1;
  auto sampleLut = [lut_rgb, n](int32_t r, int32_t g, int32_t b, int32_t ch) -> double {
    const std::size_t nu = static_cast<std::size_t>(n);
    const std::size_t idx = ((static_cast<std::size_t>(b) * nu + static_cast<std::size_t>(g)) * nu +
                             static_cast<std::size_t>(r)) * 3 + static_cast<std::size_t>(ch);
    return static_cast<double>(lut_rgb[idx]);
  };

  const std::size_t total = static_cast<std::size_t>(width) * static_cast<std::size_t>(height) * 4;
  for (std::size_t i = 0; i < total; i += 4) {
    if (rgba[i + 3] == 0) {
      continue;
    }

    const double rn = std::clamp((static_cast<double>(rgba[i]) / 255.0 - domain_min[0]) * inv_span[0], 0.0, 1.0);
    const double gn = std::clamp((static_cast<double>(rgba[i + 1]) / 255.0 - domain_min[1]) * inv_span[1], 0.0, 1.0);
    const double bn = std::clamp((static_cast<double>(rgba[i + 2]) / 255.0 - domain_min[2]) * inv_span[2], 0.0, 1.0);

    const double rf = rn * static_cast<double>(n_max);
    const double gf = gn * static_cast<double>(n_max);
    const double bf = bn * static_cast<double>(n_max);

    const int32_t r0 = std::clamp(static_cast<int32_t>(std::floor(rf)), 0, n_max);
    const int32_t g0 = std::clamp(static_cast<int32_t>(std::floor(gf)), 0, n_max);
    const int32_t b0 = std::clamp(static_cast<int32_t>(std::floor(bf)), 0, n_max);
    const int32_t r1 = std::min(r0 + 1, n_max);
    const int32_t g1 = std::min(g0 + 1, n_max);
    const int32_t b1 = std::min(b0 + 1, n_max);

    const double dr = rf - static_cast<double>(r0);
    const double dg = gf - static_cast<double>(g0);
    const double db = bf - static_cast<double>(b0);

    for (std::size_t ch = 0; ch < 3; ++ch) {
      const int32_t ch_i = static_cast<int32_t>(ch);
      const double c000 = sampleLut(r0, g0, b0, ch_i);
      const double c100 = sampleLut(r1, g0, b0, ch_i);
      const double c010 = sampleLut(r0, g1, b0, ch_i);
      const double c110 = sampleLut(r1, g1, b0, ch_i);
      const double c001 = sampleLut(r0, g0, b1, ch_i);
      const double c101 = sampleLut(r1, g0, b1, ch_i);
      const double c011 = sampleLut(r0, g1, b1, ch_i);
      const double c111 = sampleLut(r1, g1, b1, ch_i);

      const double c00 = c000 * (1.0 - dr) + c100 * dr;
      const double c10 = c010 * (1.0 - dr) + c110 * dr;
      const double c01 = c001 * (1.0 - dr) + c101 * dr;
      const double c11 = c011 * (1.0 - dr) + c111 * dr;

      const double c0 = c00 * (1.0 - dg) + c10 * dg;
      const double c1 = c01 * (1.0 - dg) + c11 * dg;
      const double lut_val = std::clamp(c0 * (1.0 - db) + c1 * db, 0.0, 1.0) * 255.0;
      const double blended = static_cast<double>(rgba[i + ch]) * (1.0 - mix) + lut_val * mix;
      rgba[i + ch] = ClampByte(blended);
    }
  }
  return 1;
}

}  // namespace

extern "C" {

TDOCUT_API int32_t CoreEngine_InitGpuContext(int32_t width, int32_t height, double fps) {
  if (width <= 0 || height <= 0 || !std::isfinite(fps) || fps <= 0.0) {
    return 0;
  }
  std::lock_guard<std::mutex> lock(g_state_mutex);
  g_state.width = width;
  g_state.height = height;
  g_state.fps = fps;
  g_state.playhead_sec = 0.0;
  g_state.initialized = true;
  return 1;
}

TDOCUT_API void CoreEngine_SeekPlayhead(double time_seconds) {
  if (!std::isfinite(time_seconds)) {
    return;
  }
  std::lock_guard<std::mutex> lock(g_state_mutex);
  g_state.playhead_sec = time_seconds < 0.0 ? 0.0 : time_seconds;
}

TDOCUT_API int32_t CoreEngine_UpdateClipCrop(const char* clip_id, TdoCropPayload crop) {
  if (!clip_id || clip_id[0] == '\0' || !std::isfinite(crop.left) || !std::isfinite(crop.top) ||
      !std::isfinite(crop.width) || !std::isfinite(crop.height) ||
      crop.width <= 0.0 || crop.height <= 0.0) {
    return 0;
  }
  return 1;
}

// Compute RGB 64-bin histogram normalized L1 difference [0.0 .. 1.0] between two RGBA frames
// for threshold-based AI scene cut detection.
TDOCUT_API double CoreEngine_DetectSceneCutHistogram(
    const uint8_t* frame_a,
    const uint8_t* frame_b,
    int32_t width,
    int32_t height) {
  if (!frame_a || !frame_b || width <= 0 || height <= 0) {
    return 0.0;
  }

  constexpr int kBins = 64;
  uint32_t hist_a[kBins] = {0};
  uint32_t hist_b[kBins] = {0};

  const int64_t total_pixels = static_cast<int64_t>(width) * static_cast<int64_t>(height);
  const int64_t stride_px = total_pixels > 160000 ? 4 : 1;
  int64_t sampled = 0;

  for (int64_t p = 0; p < total_pixels; p += stride_px) {
    const int64_t off = p * 4;
    const int bin_a = ((frame_a[off] >> 6) << 4) | ((frame_a[off + 1] >> 6) << 2) | (frame_a[off + 2] >> 6);
    const int bin_b = ((frame_b[off] >> 6) << 4) | ((frame_b[off + 1] >> 6) << 2) | (frame_b[off + 2] >> 6);
    hist_a[bin_a]++;
    hist_b[bin_b]++;
    sampled++;
  }

  if (sampled == 0) {
    return 0.0;
  }
  double l1 = 0.0;
  for (int i = 0; i < kBins; ++i) {
    const double pa = static_cast<double>(hist_a[i]) / static_cast<double>(sampled);
    const double pb = static_cast<double>(hist_b[i]) / static_cast<double>(sampled);
    l1 += std::abs(pa - pb);
  }
  return std::min(1.0, l1 * 0.5);
}

// In-place RGBA chroma key matte with green/blue spill suppression and soft feathering.
// target_color: 0 = green screen, 1 = blue screen. tolerance: 0 .. 100.
TDOCUT_API int32_t CoreEngine_ApplyChromaKeyRgba(
    uint8_t* rgba,
    int32_t width,
    int32_t height,
    int32_t target_color,
    int32_t tolerance) {
  if (!rgba || width <= 0 || height <= 0) {
    return 0;
  }

  const int32_t tol = std::clamp(tolerance, 0, 100);
  const int32_t min_primary = std::max(55, static_cast<int32_t>(std::lround(115.0 - tol * 0.9)));
  const double ratio_threshold = std::max(1.08, 1.38 - tol * 0.004);
  const int64_t total_pixels = static_cast<int64_t>(width) * static_cast<int64_t>(height);

  for (int64_t p = 0; p < total_pixels; ++p) {
    const int64_t i = p * 4;
    const uint8_t r = rgba[i];
    const uint8_t g = rgba[i + 1];
    const uint8_t b = rgba[i + 2];

    const uint8_t primary = target_color == 1 ? b : g;
    const uint8_t other_max = target_color == 1 ? std::max(r, g) : std::max(r, b);

    if (primary > min_primary && static_cast<double>(primary) > static_cast<double>(other_max) * ratio_threshold) {
      const double dominance = static_cast<double>(primary) - static_cast<double>(other_max) * ratio_threshold;
      const uint8_t alpha = dominance > 28.0
          ? 0
          : ClampByte((1.0 - dominance / 28.0) * 180.0);
      rgba[i + 3] = std::min(rgba[i + 3], alpha);
      if (target_color == 1) {
        rgba[i + 2] = std::min(b, other_max);
      } else {
        rgba[i + 1] = std::min(g, other_max);
      }
    }
  }
  return 1;
}

// Parse .cube 3D LUT text into summary tonal shifts for preview/export matching.
TDOCUT_API TdoCubeLutSummary CoreEngine_ParseCubeLut(const char* cube_text) {
  TdoCubeLutSummary out{0, 0, 0, 0.0, 0.0, 0.0};
  if (!cube_text) {
    return out;
  }

  std::istringstream iss(cube_text);
  std::string line;
  double sum_r = 0.0;
  double sum_b = 0.0;
  double sum_luma = 0.0;
  double low_luma = 0.0;
  double high_luma = 0.0;
  int32_t low_count = 0;
  int32_t high_count = 0;

  while (std::getline(iss, line)) {
    const auto first = line.find_first_not_of(" \t\r\n");
    if (first == std::string::npos || line[first] == '#') {
      continue;
    }
    const std::string trimmed = line.substr(first);
    if (trimmed.rfind("LUT_3D_SIZE", 0) == 0) {
      if (out.lut_size != 0) {
        return out;
      }
      std::istringstream szs(trimmed.substr(11));
      if (!(szs >> out.lut_size) || out.lut_size < 2 || out.lut_size > 65) {
        out.lut_size = 0;
        return out;
      }
      continue;
    }
    if (trimmed.rfind("TITLE", 0) == 0 || trimmed.rfind("DOMAIN_", 0) == 0 || trimmed.rfind("LUT_1D_SIZE", 0) == 0) {
      continue;
    }
    std::istringstream ls(trimmed);
    double r = 0.0;
    double g = 0.0;
    double b = 0.0;
    if (ls >> r >> g >> b) {
      if (!std::isfinite(r) || !std::isfinite(g) || !std::isfinite(b)) {
        return out;
      }
      const double luma = 0.299 * r + 0.587 * g + 0.114 * b;
      sum_r += r;
      sum_b += b;
      sum_luma += luma;
      out.entry_count++;
      if (luma < 0.35) {
        low_luma += luma;
        low_count++;
      } else if (luma > 0.65) {
        high_luma += luma;
        high_count++;
      }
    }
  }

  if (out.entry_count <= 0 || out.lut_size < 2 || out.lut_size > 65) {
    return out;
  }
  const int64_t expected_entries =
      static_cast<int64_t>(out.lut_size) * out.lut_size * out.lut_size;
  if (static_cast<int64_t>(out.entry_count) != expected_entries) {
    return out;
  }
  const double n = static_cast<double>(out.entry_count);
  const double avg_r = sum_r / n;
  const double avg_b = sum_b / n;
  const double avg_l = sum_luma / n;
  out.warmth_shift = std::clamp((avg_r - avg_b) * 120.0, -60.0, 60.0);
  out.brightness_shift = std::clamp((avg_l - 0.5) * 110.0, -50.0, 50.0);
  const double avg_low = low_count > 0 ? (low_luma / static_cast<double>(low_count)) : 0.2;
  const double avg_high = high_count > 0 ? (high_luma / static_cast<double>(high_count)) : 0.8;
  out.contrast_shift = std::clamp(((avg_high - avg_low) - 0.6) * 85.0, -45.0, 45.0);
  out.valid = 1;
  return out;
}

// Compute normalized RMS amplitude in dBFS [-96.0 .. 0.0] over an interleaved float PCM buffer.
TDOCUT_API double CoreEngine_ComputeRmsDbfs(const float* pcm, int32_t sample_count) {
  if (!pcm || sample_count <= 0) {
    return -96.0;
  }
  double sum_sq = 0.0;
  int32_t valid_count = 0;
  for (int32_t i = 0; i < sample_count; ++i) {
    const float v = pcm[i];
    if (std::isfinite(v)) {
      const double s = static_cast<double>(v);
      sum_sq += s * s;
      ++valid_count;
    }
  }
  if (valid_count <= 0) {
    return -96.0;
  }
  const double rms = std::sqrt(sum_sq / static_cast<double>(valid_count));
  if (rms <= 1e-5) {
    return -96.0;
  }
  return std::clamp(20.0 * std::log10(rms), -96.0, 0.0);
}

// Allocate & copy RGBA buffer helper for native C# P/Invoke zero-leak roundtrips.
TDOCUT_API uint8_t* CoreEngine_CloneBuffer(const uint8_t* src, int32_t byte_len) {
  if (!src || byte_len <= 0) {
    return nullptr;
  }
  auto* dst = static_cast<uint8_t*>(std::malloc(static_cast<std::size_t>(byte_len)));
  if (dst) {
    std::memcpy(dst, src, static_cast<std::size_t>(byte_len));
  }
  return dst;
}

// Compute normalized Laplacian edge-focus sharpness score on an RGBA frame.
TDOCUT_API double CoreEngine_ComputeLaplacianSharpness(
    const uint8_t* rgba,
    int32_t width,
    int32_t height) {
  if (!rgba || width < 3 || height < 3) {
    return 0.0;
  }
  const int32_t stride = width * 4;
  auto lumaAt = [rgba, stride](int32_t x, int32_t y) -> double {
    const std::size_t idx = static_cast<std::size_t>(y) * static_cast<std::size_t>(stride) +
                            static_cast<std::size_t>(x) * 4;
    return Rec601Luma(rgba[idx], rgba[idx + 1], rgba[idx + 2]);
  };

  double sum = 0.0;
  double sum_sq = 0.0;
  int64_t count = 0;
  for (int32_t y = 1; y < height - 1; ++y) {
    for (int32_t x = 1; x < width - 1; ++x) {
      const double center = 4.0 * lumaAt(x, y);
      const double lap =
          lumaAt(x - 1, y) + lumaAt(x + 1, y) + lumaAt(x, y - 1) + lumaAt(x, y + 1) - center;
      sum += lap;
      sum_sq += lap * lap;
      count++;
    }
  }
  if (count <= 0) {
    return 0.0;
  }
  const double mean = sum / static_cast<double>(count);
  return std::max(0.0, (sum_sq / static_cast<double>(count)) - (mean * mean));
}

// Apply trilinear 3D LUT interpolation over lut_rgb [lut_size^3 * 3] directly on an RGBA buffer.
TDOCUT_API int32_t CoreEngine_ApplyCubeLutRgba(
    uint8_t* rgba,
    int32_t width,
    int32_t height,
    const float* lut_rgb,
    int32_t lut_size,
    double intensity) {
  constexpr std::array<double, 3> kDomainMin{0.0, 0.0, 0.0};
  constexpr std::array<double, 3> kDomainMax{1.0, 1.0, 1.0};
  return ApplyCubeLutRgbaWithDomain(rgba, width, height, lut_rgb, lut_size, kDomainMin, kDomainMax, intensity);
}

// Parse raw Adobe .cube 3D LUT text (including DOMAIN_MIN / DOMAIN_MAX) and apply trilinear interpolation.
TDOCUT_API int32_t CoreEngine_ApplyFullCubeLutRgba(
    uint8_t* rgba,
    int32_t width,
    int32_t height,
    const char* cube_text,
    double intensity) {
  if (!rgba || !cube_text || width <= 0 || height <= 0 || !std::isfinite(intensity)) {
    return 0;
  }

  try {
    std::istringstream iss(cube_text);
    std::string line;
    int32_t lut_size = 0;
    std::array<double, 3> domain_min{0.0, 0.0, 0.0};
    std::array<double, 3> domain_max{1.0, 1.0, 1.0};
    std::vector<float> lut_rgb;

    while (std::getline(iss, line)) {
      const auto first = line.find_first_not_of(" \t\r\n");
      if (first == std::string::npos || line[first] == '#') {
        continue;
      }
      const std::string trimmed = line.substr(first);
      if (trimmed.rfind("LUT_3D_SIZE", 0) == 0) {
        std::istringstream szs(trimmed.substr(11));
        if (!(szs >> lut_size) || lut_size < 2 || lut_size > 128) {
          return 0;
        }
        const std::size_t expected =
            static_cast<std::size_t>(lut_size) * static_cast<std::size_t>(lut_size) *
            static_cast<std::size_t>(lut_size) * 3;
        lut_rgb.reserve(expected);
        continue;
      }
      if (trimmed.rfind("DOMAIN_MIN", 0) == 0) {
        std::istringstream ds(trimmed.substr(10));
        double r = 0.0, g = 0.0, b = 0.0;
        if ((ds >> r >> g >> b) && std::isfinite(r) && std::isfinite(g) && std::isfinite(b)) {
          domain_min = {r, g, b};
        }
        continue;
      }
      if (trimmed.rfind("DOMAIN_MAX", 0) == 0) {
        std::istringstream ds(trimmed.substr(10));
        double r = 1.0, g = 1.0, b = 1.0;
        if ((ds >> r >> g >> b) && std::isfinite(r) && std::isfinite(g) && std::isfinite(b)) {
          domain_max = {r, g, b};
        }
        continue;
      }
      if (trimmed.rfind("TITLE", 0) == 0 || trimmed.rfind("LUT_1D_SIZE", 0) == 0) {
        continue;
      }
      std::istringstream ls(trimmed);
      float r = 0.0f;
      float g = 0.0f;
      float b = 0.0f;
      if ((ls >> r >> g >> b) && std::isfinite(r) && std::isfinite(g) && std::isfinite(b)) {
        lut_rgb.push_back(r);
        lut_rgb.push_back(g);
        lut_rgb.push_back(b);
      }
    }

    if (lut_size < 2) {
      return 0;
    }
    for (int c = 0; c < 3; ++c) {
      if (!std::isfinite(domain_min[c]) || !std::isfinite(domain_max[c]) ||
          domain_max[c] <= domain_min[c]) {
        return 0;
      }
    }
    const std::size_t expected =
        static_cast<std::size_t>(lut_size) * static_cast<std::size_t>(lut_size) *
        static_cast<std::size_t>(lut_size) * 3;
    if (lut_rgb.size() != expected) {
      return 0;
    }

    return ApplyCubeLutRgbaWithDomain(
        rgba, width, height, lut_rgb.data(), lut_size, domain_min, domain_max, intensity);
  } catch (...) {
    return 0;
  }
}

// In-place RGBA color grading: exposure (EV -5..+5), brightness/contrast/saturation/warmth (-100..+100).
TDOCUT_API int32_t CoreEngine_ApplyColorGradeRgba(
    uint8_t* rgba,
    int32_t width,
    int32_t height,
    double brightness,
    double contrast,
    double saturation,
    double warmth,
    double exposure) {
  if (!rgba || width <= 0 || height <= 0 ||
      !std::isfinite(brightness) || !std::isfinite(contrast) ||
      !std::isfinite(saturation) || !std::isfinite(warmth) || !std::isfinite(exposure)) {
    return 0;
  }

  const double b_val = std::clamp(brightness, -100.0, 100.0);
  const double c_val = std::clamp(contrast, -100.0, 100.0);
  const double s_val = std::clamp(saturation, -100.0, 100.0);
  const double w_val = std::clamp(warmth, -100.0, 100.0);
  const double e_val = std::clamp(exposure, -5.0, 5.0);

  if (std::abs(b_val) < 1e-6 && std::abs(c_val) < 1e-6 && std::abs(s_val) < 1e-6 &&
      std::abs(w_val) < 1e-6 && std::abs(e_val) < 1e-6) {
    return 1;
  }

  const double e_gain = std::pow(2.0, e_val);
  const double b_off = b_val / 200.0;
  const double c_fac = (100.0 + c_val) / 100.0;
  const double s_fac = (100.0 + s_val) / 100.0;
  const double w_off = w_val / 400.0;

  const std::size_t total = static_cast<std::size_t>(width) * static_cast<std::size_t>(height) * 4;
  for (std::size_t i = 0; i < total; i += 4) {
    double r = (static_cast<double>(rgba[i]) / 255.0) * e_gain + b_off;
    double g = (static_cast<double>(rgba[i + 1]) / 255.0) * e_gain + b_off;
    double b = (static_cast<double>(rgba[i + 2]) / 255.0) * e_gain + b_off;

    r = (r - 0.5) * c_fac + 0.5 + w_off;
    g = (g - 0.5) * c_fac + 0.5;
    b = (b - 0.5) * c_fac + 0.5 - w_off;

    const double luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    r = luma + (r - luma) * s_fac;
    g = luma + (g - luma) * s_fac;
    b = luma + (b - luma) * s_fac;

    rgba[i] = ClampByte(std::clamp(r, 0.0, 1.0) * 255.0);
    rgba[i + 1] = ClampByte(std::clamp(g, 0.0, 1.0) * 255.0);
    rgba[i + 2] = ClampByte(std::clamp(b, 0.0, 1.0) * 255.0);
  }
  return 1;
}

// Separable O(W * H) sliding-window RGBA box blur with clamp-to-edge boundaries.
TDOCUT_API int32_t CoreEngine_ApplyBoxBlurRgba(
    uint8_t* rgba,
    int32_t width,
    int32_t height,
    int32_t radius) {
  if (!rgba || width <= 0 || height <= 0 || radius < 0 ||
      static_cast<int64_t>(width) * static_cast<int64_t>(height) > 67108864LL) {
    return 0;
  }
  if (radius == 0) {
    return 1;
  }

  const int32_t r = std::min(radius, 128);
  const int32_t win = 2 * r + 1;
  const int32_t half_win = win / 2;
  std::vector<uint8_t> temp;
  try {
    temp.resize(static_cast<std::size_t>(width) * static_cast<std::size_t>(height) * 4);
  } catch (...) {
    return 0;
  }

  // Horizontal pass: rgba -> temp
  for (int32_t y = 0; y < height; ++y) {
    const std::size_t row_off = static_cast<std::size_t>(y) * static_cast<std::size_t>(width) * 4;
    std::array<int32_t, 4> sum{0, 0, 0, 0};
    for (int32_t k = -r; k <= r; ++k) {
      const int32_t sx = std::clamp(k, 0, width - 1);
      const std::size_t off = row_off + static_cast<std::size_t>(sx) * 4;
      for (std::size_t ch = 0; ch < 4; ++ch) {
        sum[ch] += static_cast<int32_t>(rgba[off + ch]);
      }
    }
    for (int32_t x = 0; x < width; ++x) {
      const std::size_t dst_off = row_off + static_cast<std::size_t>(x) * 4;
      for (std::size_t ch = 0; ch < 4; ++ch) {
        temp[dst_off + ch] = static_cast<uint8_t>((sum[ch] + half_win) / win);
      }
      const int32_t rem_x = std::clamp(x - r, 0, width - 1);
      const int32_t add_x = std::clamp(x + r + 1, 0, width - 1);
      const std::size_t rem_off = row_off + static_cast<std::size_t>(rem_x) * 4;
      const std::size_t add_off = row_off + static_cast<std::size_t>(add_x) * 4;
      for (std::size_t ch = 0; ch < 4; ++ch) {
        sum[ch] += static_cast<int32_t>(rgba[add_off + ch]) - static_cast<int32_t>(rgba[rem_off + ch]);
      }
    }
  }

  // Vertical pass: temp -> rgba
  const std::size_t row_stride = static_cast<std::size_t>(width) * 4;
  for (int32_t x = 0; x < width; ++x) {
    const std::size_t col_off = static_cast<std::size_t>(x) * 4;
    std::array<int32_t, 4> sum{0, 0, 0, 0};
    for (int32_t k = -r; k <= r; ++k) {
      const int32_t sy = std::clamp(k, 0, height - 1);
      const std::size_t off = static_cast<std::size_t>(sy) * row_stride + col_off;
      for (std::size_t ch = 0; ch < 4; ++ch) {
        sum[ch] += static_cast<int32_t>(temp[off + ch]);
      }
    }
    for (int32_t y = 0; y < height; ++y) {
      const std::size_t dst_off = static_cast<std::size_t>(y) * row_stride + col_off;
      for (std::size_t ch = 0; ch < 4; ++ch) {
        rgba[dst_off + ch] = static_cast<uint8_t>((sum[ch] + half_win) / win);
      }
      const int32_t rem_y = std::clamp(y - r, 0, height - 1);
      const int32_t add_y = std::clamp(y + r + 1, 0, height - 1);
      const std::size_t rem_off = static_cast<std::size_t>(rem_y) * row_stride + col_off;
      const std::size_t add_off = static_cast<std::size_t>(add_y) * row_stride + col_off;
      for (std::size_t ch = 0; ch < 4; ++ch) {
        sum[ch] += static_cast<int32_t>(temp[add_off + ch]) - static_cast<int32_t>(temp[rem_off + ch]);
      }
    }
  }

  return 1;
}

// Unsharp-mask RGBA sharpen filter (amount: 0 .. 100) preserving alpha.
TDOCUT_API int32_t CoreEngine_ApplySharpenRgba(
    uint8_t* rgba,
    int32_t width,
    int32_t height,
    double amount) {
  if (!rgba || width <= 0 || height <= 0 || !std::isfinite(amount) || amount < 0.0 ||
      static_cast<int64_t>(width) * static_cast<int64_t>(height) > 67108864LL) {
    return 0;
  }
  if (amount <= 1e-6) {
    return 1;
  }

  const double strength = std::clamp(amount, 0.0, 100.0) / 50.0;
  const std::size_t byte_len = static_cast<std::size_t>(width) * static_cast<std::size_t>(height) * 4;
  std::vector<uint8_t> blurred;
  try {
    blurred.assign(rgba, rgba + byte_len);
  } catch (...) {
    return 0;
  }
  if (CoreEngine_ApplyBoxBlurRgba(blurred.data(), width, height, 1) == 0) {
    return 0;
  }

  for (std::size_t i = 0; i < byte_len; i += 4) {
    for (std::size_t ch = 0; ch < 3; ++ch) {
      const double orig = static_cast<double>(rgba[i + ch]);
      const double blur = static_cast<double>(blurred[i + ch]);
      rgba[i + ch] = ClampByte(orig + strength * (orig - blur));
    }
  }
  return 1;
}

// Apply cascaded 3-band RBJ biquad EQ (120Hz lowshelf, 1kHz peaking, 6kHz highshelf)
// over interleaved float PCM with independent per-channel delay states (0 .. channels-1).
TDOCUT_API int32_t CoreEngine_ApplyBiquadEq3Band(
    float* pcm,
    int32_t sample_count,
    int32_t channels,
    double sample_rate,
    double low_db,
    double mid_db,
    double high_db) {
  if (!pcm || sample_count <= 0 || channels <= 0 || channels > 16 ||
      !std::isfinite(sample_rate) || sample_rate < 8000.0 ||
      !std::isfinite(low_db) || !std::isfinite(mid_db) || !std::isfinite(high_db)) {
    return 0;
  }
  constexpr double kPi = 3.14159265358979323846;

  auto runBiquad = [pcm, sample_count, channels](
                       double b0, double b1, double b2, double a0, double a1, double a2) {
    const double invA0 = 1.0 / a0;
    const double nb0 = b0 * invA0;
    const double nb1 = b1 * invA0;
    const double nb2 = b2 * invA0;
    const double na1 = a1 * invA0;
    const double na2 = a2 * invA0;
    for (int32_t ch = 0; ch < channels; ++ch) {
      double x1 = 0.0;
      double x2 = 0.0;
      double y1 = 0.0;
      double y2 = 0.0;
      for (int32_t i = ch; i < sample_count; i += channels) {
        const float rawSample = pcm[i];
        const double x0 = std::isfinite(rawSample) ? static_cast<double>(rawSample) : 0.0;
        const double y0 = nb0 * x0 + nb1 * x1 + nb2 * x2 - na1 * y1 - na2 * y2;
        if (!std::isfinite(y0)) {
          x1 = x2 = y1 = y2 = 0.0;
          pcm[i] = 0.0f;
          continue;
        }
        x2 = x1;
        x1 = x0;
        y2 = y1;
        y1 = y0;
        pcm[i] = static_cast<float>(y0);
      }
    }
  };

  const double lowGain = std::clamp(low_db, -12.0, 12.0);
  if (std::abs(lowGain) >= 0.25) {
    const double A = std::pow(10.0, lowGain / 40.0);
    const double w0 = 2.0 * kPi * (120.0 / sample_rate);
    const double cw = std::cos(w0);
    const double sw = std::sin(w0);
    const double alpha = sw / std::sqrt(2.0);
    const double twoSqrtAAlpha = 2.0 * std::sqrt(A) * alpha;
    runBiquad(
        A * ((A + 1.0) - (A - 1.0) * cw + twoSqrtAAlpha),
        2.0 * A * ((A - 1.0) - (A + 1.0) * cw),
        A * ((A + 1.0) - (A - 1.0) * cw - twoSqrtAAlpha),
        (A + 1.0) + (A - 1.0) * cw + twoSqrtAAlpha,
        -2.0 * ((A - 1.0) + (A + 1.0) * cw),
        (A + 1.0) + (A - 1.0) * cw - twoSqrtAAlpha);
  }

  const double midGain = std::clamp(mid_db, -12.0, 12.0);
  if (std::abs(midGain) >= 0.25) {
    const double A = std::pow(10.0, midGain / 40.0);
    const double w0 = 2.0 * kPi * (1000.0 / sample_rate);
    const double cw = std::cos(w0);
    const double sw = std::sin(w0);
    const double alpha = sw / 2.0;  // Q = 1.0
    runBiquad(
        1.0 + alpha * A,
        -2.0 * cw,
        1.0 - alpha * A,
        1.0 + alpha / A,
        -2.0 * cw,
        1.0 - alpha / A);
  }

  const double highGain = std::clamp(high_db, -12.0, 12.0);
  if (std::abs(highGain) >= 0.25) {
    const double A = std::pow(10.0, highGain / 40.0);
    const double w0 = 2.0 * kPi * std::min(0.45, 6000.0 / sample_rate);
    const double cw = std::cos(w0);
    const double sw = std::sin(w0);
    const double alpha = sw / std::sqrt(2.0);
    const double twoSqrtAAlpha = 2.0 * std::sqrt(A) * alpha;
    runBiquad(
        A * ((A + 1.0) + (A - 1.0) * cw + twoSqrtAAlpha),
        -2.0 * A * ((A - 1.0) + (A + 1.0) * cw),
        A * ((A + 1.0) + (A - 1.0) * cw - twoSqrtAAlpha),
        (A + 1.0) - (A - 1.0) * cw + twoSqrtAAlpha,
        2.0 * ((A - 1.0) - (A + 1.0) * cw),
        (A + 1.0) - (A - 1.0) * cw - twoSqrtAAlpha);
  }
  const int32_t total = sample_count;
  for (int32_t i = 0; i < total; ++i) {
    pcm[i] = std::isfinite(pcm[i]) ? std::clamp(pcm[i], -1.0F, 1.0F) : 0.0F;
  }
  return 1;
}

// Compute anti-shake stabilization crop scale factor: 0=none(1.0), 1=minimum(1.03), 2=recommended(1.06), 3=most_stable(1.12).
TDOCUT_API double CoreEngine_ComputeStabilizeZoom(int32_t stabilize_level) {
  switch (stabilize_level) {
    case 1:
      return 1.03;
    case 2:
      return 1.06;
    case 3:
      return 1.12;
    default:
      return 1.0;
  }
}

// Estimate average luminance delta [0..255] between two RGBA frames for de-flicker analysis.
TDOCUT_API double CoreEngine_EstimateFlickerDelta(
    const uint8_t* frame_a,
    const uint8_t* frame_b,
    int32_t width,
    int32_t height) {
  if (!frame_a || !frame_b || width <= 0 || height <= 0) {
    return 0.0;
  }
  const std::size_t pixel_count = static_cast<std::size_t>(width) * static_cast<std::size_t>(height);
  double mean_a = 0.0;
  double mean_b = 0.0;
  const std::size_t stride = std::max<std::size_t>(1, pixel_count / 4096);
  std::size_t sampled = 0;
  for (std::size_t i = 0; i < pixel_count; i += stride) {
    const std::size_t p = i * 4;
    mean_a += Rec601Luma(frame_a[p], frame_a[p + 1], frame_a[p + 2]);
    mean_b += Rec601Luma(frame_b[p], frame_b[p + 1], frame_b[p + 2]);
    sampled++;
  }
  if (sampled == 0) {
    return 0.0;
  }
  return std::abs((mean_a / static_cast<double>(sampled)) - (mean_b / static_cast<double>(sampled)));
}

// Compute deterministic frame metrics and cubic ease-out curve for Motif overlays.
TDOCUT_API TdoMotifFrameMetrics CoreEngine_ComputeMotifMetrics(
    double local_time_sec,
    double duration_sec) {
  const double safe_dur = std::max(0.1, std::isfinite(duration_sec) ? duration_sec : 4.0);
  const double safe_t = std::clamp(std::isfinite(local_time_sec) ? local_time_sec : 0.0, 0.0, safe_dur);
  const double progress = std::clamp(safe_t / safe_dur, 0.0, 1.0);
  const double inv = 1.0 - progress;
  const double eased = 1.0 - (inv * inv * inv);
  return {
      progress,
      eased,
      std::max(0.0, safe_dur - safe_t),
      static_cast<int32_t>(std::lround(progress * 100.0)),
  };
}

// Compute LUFS target linear gain multiplier (-14 / -16 / -23 LUFS targets).
TDOCUT_API double CoreEngine_ComputeLufsGainScalar(
    double measured_lufs,
    double target_lufs) {
  if (!std::isfinite(measured_lufs) || !std::isfinite(target_lufs)) {
    return 1.0;
  }
  const double delta_db = std::clamp(target_lufs - measured_lufs, -18.0, 18.0);
  return std::pow(10.0, delta_db / 20.0);
}

// Align an SFX clip start time so its peak transient lands cleanly on an animation/cut impact.
TDOCUT_API double CoreEngine_AlignSfxStartToImpact(
    double impact_time_sec,
    double peak_offset_sec) {
  if (!std::isfinite(impact_time_sec)) {
    return 0.0;
  }
  const double safe_peak = std::max(0.0, std::isfinite(peak_offset_sec) ? peak_offset_sec : 0.0);
  return std::max(0.0, impact_time_sec - safe_peak);
}

// Apply deterministic temporal film grain per frame index onto RGBA pixels.
TDOCUT_API int32_t CoreEngine_ApplyDeterministicGrain(
    uint8_t* rgba,
    int32_t width,
    int32_t height,
    double amount_0_to_100,
    int32_t frame_seed) {
  if (!rgba || width <= 0 || height <= 0 || !std::isfinite(amount_0_to_100) || amount_0_to_100 < 0.0 ||
      static_cast<int64_t>(width) * static_cast<int64_t>(height) > 67108864LL) {
    return 0;
  }
  if (amount_0_to_100 <= 0.1) {
    return 1;
  }
  const double amp = std::clamp(amount_0_to_100, 0.0, 100.0) * 0.28;
  const std::size_t total = static_cast<std::size_t>(width) * static_cast<std::size_t>(height);
  uint32_t state = static_cast<uint32_t>(frame_seed) * 747796405u + 2891336453u;
  if (state == 0u) state = 1u;
  for (std::size_t i = 0; i < total; ++i) {
    state ^= state << 13;
    state ^= state >> 17;
    state ^= state << 5;
    const double n = (static_cast<double>(state & 0xFFFFu) / 32767.5) - 1.0;
    const double delta = n * amp;
    const std::size_t p = i * 4;
    for (std::size_t ch = 0; ch < 3; ++ch) {
      rgba[p + ch] = ClampByte(static_cast<double>(rgba[p + ch]) + delta);
    }
  }
  return 1;
}

// Apply Hermite smoothstep alpha edge feathering around cutout silhouettes.
TDOCUT_API int32_t CoreEngine_ApplyAlphaEdgeFeather(
    uint8_t* rgba,
    int32_t width,
    int32_t height,
    double soft_low,
    double soft_high) {
  if (!rgba || width <= 0 || height <= 0 || !std::isfinite(soft_low) || !std::isfinite(soft_high)) {
    return 0;
  }
  const double lo = std::clamp(soft_low, 0.0, 250.0);
  const double hi = std::max(lo + 1.0, std::clamp(soft_high, 1.0, 255.0));
  const std::size_t total = static_cast<std::size_t>(width) * static_cast<std::size_t>(height);
  for (std::size_t i = 0; i < total; ++i) {
    const std::size_t aIdx = i * 4 + 3;
    const double a = static_cast<double>(rgba[aIdx]);
    if (a <= lo) {
      rgba[aIdx] = 0;
    } else if (a < hi) {
      const double t = (a - lo) / (hi - lo);
      const double hermite = t * t * (3.0 - 2.0 * t);
      rgba[aIdx] = ClampByte(hermite * 255.0);
    }
  }
  return 1;
}

// Compute FNV-1a 64-bit timeline clip hash for fast O(1) Timeline Diff comparisons.
TDOCUT_API uint64_t CoreEngine_ComputeClipHash64(
    const char* clip_id,
    int32_t track_index,
    double start_time,
    double duration,
    double speed,
    double volume) {
  uint64_t hash = 14695981039346656037ULL;
  auto mixBytes = [&hash](const uint8_t* ptr, std::size_t len) {
    for (std::size_t i = 0; i < len; ++i) {
      hash ^= static_cast<uint64_t>(ptr[i]);
      hash *= 1099511628211ULL;
    }
  };
  if (clip_id) {
    mixBytes(reinterpret_cast<const uint8_t*>(clip_id), std::strlen(clip_id));
  }
  const double safeStart = std::isfinite(start_time) ? start_time : 0.0;
  const double safeDur = std::isfinite(duration) ? duration : 0.0;
  const double safeSpeed = std::isfinite(speed) ? speed : 1.0;
  const double safeVol = std::isfinite(volume) ? volume : 100.0;
  const int64_t t_q = static_cast<int64_t>(std::lround(safeStart * 1000.0));
  const int64_t d_q = static_cast<int64_t>(std::lround(safeDur * 1000.0));
  const int64_t s_q = static_cast<int64_t>(std::lround(safeSpeed * 1000.0));
  const int64_t v_q = static_cast<int64_t>(std::lround(safeVol * 100.0));
  mixBytes(reinterpret_cast<const uint8_t*>(&track_index), sizeof(track_index));
  mixBytes(reinterpret_cast<const uint8_t*>(&t_q), sizeof(t_q));
  mixBytes(reinterpret_cast<const uint8_t*>(&d_q), sizeof(d_q));
  mixBytes(reinterpret_cast<const uint8_t*>(&s_q), sizeof(s_q));
  mixBytes(reinterpret_cast<const uint8_t*>(&v_q), sizeof(v_q));
  return hash;
}

TDOCUT_API TdoVideoScopeSummary CoreEngine_AnalyzeRgbaScopes(
    const uint8_t* rgba,
    int32_t width,
    int32_t height,
    uint32_t* out_luma_hist_256) {
  const auto res = tdocut::scopes::analyze_rgba_scopes(rgba, width, height);
  if (out_luma_hist_256) {
    std::copy(res.luma.begin(), res.luma.end(), out_luma_hist_256);
  }
  TdoVideoScopeSummary out{};
  out.valid = res.summary.valid;
  out.pixel_count = res.summary.pixel_count;
  out.mean_luma = res.summary.mean_luma;
  out.mean_r = res.summary.mean_r;
  out.mean_g = res.summary.mean_g;
  out.mean_b = res.summary.mean_b;
  out.p5_luma = res.summary.p5_luma;
  out.p50_luma = res.summary.p50_luma;
  out.p95_luma = res.summary.p95_luma;
  out.clipped_white_pct = res.summary.clipped_white_pct;
  out.crushed_black_pct = res.summary.crushed_black_pct;
  out.broadcast_legal_pct = res.summary.broadcast_legal_pct;
  return out;
}

TDOCUT_API int32_t CoreEngine_UnblackenRgba(
    uint8_t* rgba,
    int32_t width,
    int32_t height,
    double luma_threshold,
    double radial_feather) {
  return tdocut::vfx::unblacken_rgba(rgba, width, height, luma_threshold, radial_feather) ? 1 : 0;
}

TDOCUT_API int32_t CoreEngine_CompositeScreenRgba(
    uint8_t* dst_rgba,
    const uint8_t* src_rgba,
    int32_t width,
    int32_t height,
    double opacity) {
  return tdocut::vfx::composite_screen_rgba(dst_rgba, src_rgba, width, height, opacity) ? 1 : 0;
}

TDOCUT_API void CoreEngine_FreeBuffer(void* ptr) {
  if (ptr) {
    std::free(ptr);
  }
}

}  // extern "C"
