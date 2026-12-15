#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <sstream>
#include <string>

#if defined(_WIN32)
#define TDOCUT_API __declspec(dllexport)
#else
#define TDOCUT_API __attribute__((visibility("default")))
#endif

namespace {

struct EngineState {
  int width = 1920;
  int height = 1080;
  double fps = 30.0;
  double playhead_sec = 0.0;
  bool initialized = false;
};

EngineState g_state;

}  // namespace

extern "C" {

struct TdoCropPayload {
  double left;
  double top;
  double width;
  double height;
};

struct TdoCubeLutSummary {
  int32_t valid;
  int32_t lut_size;
  int32_t entry_count;
  double warmth_shift;
  double brightness_shift;
  double contrast_shift;
};

struct TdoMotifFrameMetrics {
  double progress;
  double eased_progress;
  double remaining_sec;
  int32_t pct;
};

TDOCUT_API int32_t CoreEngine_InitGpuContext(int32_t width, int32_t height, double fps) {
  if (width <= 0 || height <= 0 || fps <= 0.0) {
    return 0;
  }
  g_state.width = width;
  g_state.height = height;
  g_state.fps = fps;
  g_state.playhead_sec = 0.0;
  g_state.initialized = true;
  return 1;
}

TDOCUT_API void CoreEngine_SeekPlayhead(double time_seconds) {
  g_state.playhead_sec = time_seconds < 0.0 ? 0.0 : time_seconds;
}

TDOCUT_API int32_t CoreEngine_UpdateClipCrop(const char* clip_id, TdoCropPayload crop) {
  if (!clip_id || clip.width <= 0.0 || crop.height <= 0.0) {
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

  if (sampled == 0) return 0.0;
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
          : static_cast<uint8_t>(std::clamp(std::lround((1.0 - dominance / 28.0) * 180.0), 0L, 255L));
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
  if (!cube_text) return out;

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
    if (first == std::string::npos || line[first] == '#') continue;
    std::string trimmed = line.substr(first);
    if (trimmed.rfind("LUT_3D_SIZE", 0) == 0) {
      std::istringstream szs(trimmed.substr(11));
      szs >> out.lut_size;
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

  if (out.entry_count <= 0) return out;
  const double n = static_cast<double>(out.entry_count);
  const double avg_r = sum_r / n;
  const double avg_b = sum_b / n;
  const double avg_l = sum_luma / n;
  out.warmth_shift = std::clamp((avg_r - avg_b) * 120.0, -60.0, 60.0);
  out.brightness_shift = std::clamp((avg_l - 0.5) * 110.0, -50.0, 50.0);
  const double avg_low = low_count > 0 ? (low_luma / low_count) : 0.2;
  const double avg_high = high_count > 0 ? (high_luma / high_count) : 0.8;
  out.contrast_shift = std::clamp(((avg_high - avg_low) - 0.6) * 85.0, -45.0, 45.0);
  out.valid = 1;
  return out;
}

// Compute normalized RMS amplitude in dBFS [-96.0 .. 0.0] over an interleaved float PCM buffer.
TDOCUT_API double CoreEngine_ComputeRmsDbfs(const float* pcm, int32_t sample_count) {
  if (!pcm || sample_count <= 0) return -96.0;
  double sum_sq = 0.0;
  for (int32_t i = 0; i < sample_count; ++i) {
    const double s = static_cast<double>(pcm[i]);
    sum_sq += s * s;
  }
  const double rms = std::sqrt(sum_sq / static_cast<double>(sample_count));
  if (rms <= 1e-5) return -96.0;
  return std::clamp(20.0 * std::log10(rms), -96.0, 0.0);
}

// Allocate & copy RGBA buffer helper for native C# P/Invoke zero-leak roundtrips.
TDOCUT_API uint8_t* CoreEngine_CloneBuffer(const uint8_t* src, int32_t byte_len) {
  if (!src || byte_len <= 0) return nullptr;
  auto* dst = static_cast<uint8_t*>(std::malloc(static_cast<size_t>(byte_len)));
  if (dst) {
    std::memcpy(dst, src, static_cast<size_t>(byte_len));
  }
  return dst;
}

// Compute normalized Laplacian edge-focus sharpness score on an RGBA frame.
TDOCUT_API double CoreEngine_ComputeLaplacianSharpness(
    const uint8_t* rgba,
    int32_t width,
    int32_t height) {
  if (!rgba || width < 3 || height < 3) return 0.0;
  const int32_t stride = width * 4;
  auto lumaAt = [rgba, stride](int32_t x, int32_t y) -> double {
    const size_t idx = static_cast<size_t>(y * stride + x * 4);
    return 0.299 * rgba[idx] + 0.587 * rgba[idx + 1] + 0.114 * rgba[idx + 2];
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
  if (count <= 0) return 0.0;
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
  if (!rgba || !lut_rgb || width <= 0 || height <= 0 || lut_size < 2) return 0;
  const double mix = std::clamp(intensity, 0.0, 1.0);
  if (mix <= 0.001) return 1;

  const int32_t n = lut_size;
  const int32_t n_max = n - 1;
  auto sampleLut = [lut_rgb, n](int32_t r, int32_t g, int32_t b, int32_t ch) -> double {
    const size_t idx = static_cast<size_t>(((b * n + g) * n + r) * 3 + ch);
    return static_cast<double>(lut_rgb[idx]);
  };

  const size_t total = static_cast<size_t>(width) * static_cast<size_t>(height) * 4;
  for (size_t i = 0; i < total; i += 4) {
    if (rgba[i + 3] == 0) continue;
    const double rf = (rgba[i] / 255.0) * n_max;
    const double gf = (rgba[i + 1] / 255.0) * n_max;
    const double bf = (rgba[i + 2] / 255.0) * n_max;

    const int32_t r0 = std::clamp(static_cast<int32_t>(rf), 0, n_max);
    const int32_t g0 = std::clamp(static_cast<int32_t>(gf), 0, n_max);
    const int32_t b0 = std::clamp(static_cast<int32_t>(bf), 0, n_max);
    const int32_t r1 = std::min(r0 + 1, n_max);
    const int32_t g1 = std::min(g0 + 1, n_max);
    const int32_t b1 = std::min(b0 + 1, n_max);

    const double dr = rf - r0;
    const double dg = gf - g0;
    const double db = bf - b0;

    for (int32_t ch = 0; ch < 3; ++ch) {
      const double c000 = sampleLut(r0, g0, b0, ch);
      const double c100 = sampleLut(r1, g0, b0, ch);
      const double c010 = sampleLut(r0, g1, b0, ch);
      const double c110 = sampleLut(r1, g1, b0, ch);
      const double c001 = sampleLut(r0, g0, b1, ch);
      const double c101 = sampleLut(r1, g0, b1, ch);
      const double c011 = sampleLut(r0, g1, b1, ch);
      const double c111 = sampleLut(r1, g1, b1, ch);

      const double c00 = c000 * (1.0 - dr) + c100 * dr;
      const double c10 = c010 * (1.0 - dr) + c110 * dr;
      const double c01 = c001 * (1.0 - dr) + c101 * dr;
      const double c11 = c011 * (1.0 - dr) + c111 * dr;

      const double c0 = c00 * (1.0 - dg) + c10 * dg;
      const double c1 = c01 * (1.0 - dg) + c11 * dg;
      const double lut_val = std::clamp(c0 * (1.0 - db) + c1 * db, 0.0, 1.0) * 255.0;
      const double blended = static_cast<double>(rgba[i + ch]) * (1.0 - mix) + lut_val * mix;
      rgba[i + ch] = static_cast<uint8_t>(std::clamp(std::lround(blended), 0L, 255L));
    }
  }
  return 1;
}

// Apply cascaded 3-band RBJ biquad EQ (120Hz lowshelf, 1kHz peaking, 6kHz highshelf) to mono/interleaved float PCM.
TDOCUT_API int32_t CoreEngine_ApplyBiquadEq3Band(
    float* pcm,
    int32_t sample_count,
    double sample_rate,
    double low_db,
    double mid_db,
    double high_db) {
  if (!pcm || sample_count <= 0 || sample_rate < 8000.0) return 0;
  constexpr double kPi = 3.14159265358979323846;

  auto runBiquad = [pcm, sample_count](
                       double b0, double b1, double b2, double a0, double a1, double a2) {
    const double invA0 = 1.0 / a0;
    const double nb0 = b0 * invA0;
    const double nb1 = b1 * invA0;
    const double nb2 = b2 * invA0;
    const double na1 = a1 * invA0;
    const double na2 = a2 * invA0;
    double x1 = 0.0, x2 = 0.0, y1 = 0.0, y2 = 0.0;
    for (int32_t i = 0; i < sample_count; ++i) {
      const double x0 = static_cast<double>(pcm[i]);
      const double y0 = nb0 * x0 + nb1 * x1 + nb2 * x2 - na1 * y1 - na2 * y2;
      x2 = x1;
      x1 = x0;
      y2 = y1;
      y1 = y0;
      pcm[i] = static_cast<float>(std::clamp(y0, -1.0, 1.0));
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
  if (!frame_a || !frame_b || width <= 0 || height <= 0) return 0.0;
  const size_t pixel_count = static_cast<size_t>(width) * static_cast<size_t>(height);
  double mean_a = 0.0;
  double mean_b = 0.0;
  const size_t stride = std::max<size_t>(1, pixel_count / 4096);
  size_t sampled = 0;
  for (size_t i = 0; i < pixel_count; i += stride) {
    const size_t p = i * 4;
    mean_a += 0.299 * frame_a[p] + 0.587 * frame_a[p + 1] + 0.114 * frame_a[p + 2];
    mean_b += 0.299 * frame_b[p] + 0.587 * frame_b[p + 1] + 0.114 * frame_b[p + 2];
    sampled++;
  }
  if (sampled == 0) return 0.0;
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
  if (!std::isfinite(measured_lufs) || !std::isfinite(target_lufs)) return 1.0;
  const double delta_db = std::clamp(target_lufs - measured_lufs, -18.0, 18.0);
  return std::pow(10.0, delta_db / 20.0);
}

// Align an SFX clip start time so its peak transient lands cleanly on an animation/cut impact.
TDOCUT_API double CoreEngine_AlignSfxStartToImpact(
    double impact_time_sec,
    double peak_offset_sec) {
  if (!std::isfinite(impact_time_sec)) return 0.0;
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
  if (!rgba || width <= 0 || height <= 0 || amount_0_to_100 <= 0.1) return 0;
  const double amp = std::clamp(amount_0_to_100, 0.0, 100.0) * 0.28;
  const size_t total = static_cast<size_t>(width) * static_cast<size_t>(height);
  uint32_t state = static_cast<uint32_t>(frame_seed) * 747796405u + 2891336453u;
  for (size_t i = 0; i < total; ++i) {
    state ^= state << 13;
    state ^= state >> 17;
    state ^= state << 5;
    const double n = (static_cast<double>(state & 0xFFFFu) / 32767.5) - 1.0;
    const double delta = n * amp;
    const size_t p = i * 4;
    for (int ch = 0; ch < 3; ++ch) {
      rgba[p + ch] = static_cast<uint8_t>(std::clamp(std::lround(rgba[p + ch] + delta), 0L, 255L));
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
  if (!rgba || width <= 0 || height <= 0) return 0;
  const double lo = std::clamp(soft_low, 0.0, 250.0);
  const double hi = std::max(lo + 1.0, std::clamp(soft_high, 1.0, 255.0));
  const size_t total = static_cast<size_t>(width) * static_cast<size_t>(height);
  for (size_t i = 0; i < total; ++i) {
    const size_t aIdx = i * 4 + 3;
    const double a = static_cast<double>(rgba[aIdx]);
    if (a <= lo) {
      rgba[aIdx] = 0;
    } else if (a < hi) {
      const double t = (a - lo) / (hi - lo);
      const double hermite = t * t * (3.0 - 2.0 * t);
      rgba[aIdx] = static_cast<uint8_t>(std::clamp(std::lround(hermite * 255.0), 0L, 255L));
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
  auto mixBytes = [&hash](const uint8_t* ptr, size_t len) {
    for (size_t i = 0; i < len; ++i) {
      hash ^= static_cast<uint64_t>(ptr[i]);
      hash *= 1099511628211ULL;
    }
  };
  if (clip_id) {
    mixBytes(reinterpret_cast<const uint8_t*>(clip_id), std::strlen(clip_id));
  }
  const int64_t t_q = static_cast<int64_t>(std::lround(start_time * 1000.0));
  const int64_t d_q = static_cast<int64_t>(std::lround(duration * 1000.0));
  const int64_t s_q = static_cast<int64_t>(std::lround(speed * 1000.0));
  const int64_t v_q = static_cast<int64_t>(std::lround(volume * 100.0));
  mixBytes(reinterpret_cast<const uint8_t*>(&track_index), sizeof(track_index));
  mixBytes(reinterpret_cast<const uint8_t*>(&t_q), sizeof(t_q));
  mixBytes(reinterpret_cast<const uint8_t*>(&d_q), sizeof(d_q));
  mixBytes(reinterpret_cast<const uint8_t*>(&s_q), sizeof(s_q));
  mixBytes(reinterpret_cast<const uint8_t*>(&v_q), sizeof(v_q));
  return hash;
}

TDOCUT_API void CoreEngine_FreeBuffer(void* ptr) {
  if (ptr) {
    std::free(ptr);
  }
}

}  // extern "C"
