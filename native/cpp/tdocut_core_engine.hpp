#ifndef TDOCUT_CORE_ENGINE_HPP
#define TDOCUT_CORE_ENGINE_HPP

#include <cstdint>

#if defined(TDOCUT_STATIC)
#define TDOCUT_API
#elif defined(_WIN32)
#define TDOCUT_API __declspec(dllexport)
#elif defined(__GNUC__) || defined(__clang__)
#define TDOCUT_API __attribute__((visibility("default")))
#else
#define TDOCUT_API
#endif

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

struct TdoVideoScopeSummary {
  int32_t valid;
  int32_t pixel_count;
  double mean_luma;
  double mean_r;
  double mean_g;
  double mean_b;
  double p5_luma;
  double p50_luma;
  double p95_luma;
  double clipped_white_pct;
  double crushed_black_pct;
  double broadcast_legal_pct;
};

TDOCUT_API int32_t CoreEngine_InitGpuContext(int32_t width, int32_t height, double fps);
TDOCUT_API void CoreEngine_SeekPlayhead(double time_seconds);
TDOCUT_API int32_t CoreEngine_UpdateClipCrop(const char* clip_id, TdoCropPayload crop);

TDOCUT_API double CoreEngine_DetectSceneCutHistogram(
    const uint8_t* frame_a,
    const uint8_t* frame_b,
    int32_t width,
    int32_t height);

TDOCUT_API int32_t CoreEngine_ApplyChromaKeyRgba(
    uint8_t* rgba,
    int32_t width,
    int32_t height,
    int32_t target_color,
    int32_t tolerance);

TDOCUT_API TdoCubeLutSummary CoreEngine_ParseCubeLut(const char* cube_text);

TDOCUT_API double CoreEngine_ComputeRmsDbfs(const float* pcm, int32_t sample_count);

TDOCUT_API uint8_t* CoreEngine_CloneBuffer(const uint8_t* src, int32_t byte_len);

TDOCUT_API double CoreEngine_ComputeLaplacianSharpness(
    const uint8_t* rgba,
    int32_t width,
    int32_t height);

TDOCUT_API int32_t CoreEngine_ApplyCubeLutRgba(
    uint8_t* rgba,
    int32_t width,
    int32_t height,
    const float* lut_rgb,
    int32_t lut_size,
    double intensity);

TDOCUT_API int32_t CoreEngine_ApplyFullCubeLutRgba(
    uint8_t* rgba,
    int32_t width,
    int32_t height,
    const char* cube_text,
    double intensity);

TDOCUT_API int32_t CoreEngine_ApplyColorGradeRgba(
    uint8_t* rgba,
    int32_t width,
    int32_t height,
    double brightness,
    double contrast,
    double saturation,
    double warmth,
    double exposure);

TDOCUT_API int32_t CoreEngine_ApplyBoxBlurRgba(
    uint8_t* rgba,
    int32_t width,
    int32_t height,
    int32_t radius);

TDOCUT_API int32_t CoreEngine_ApplySharpenRgba(
    uint8_t* rgba,
    int32_t width,
    int32_t height,
    double amount);

TDOCUT_API int32_t CoreEngine_ApplyBiquadEq3Band(
    float* pcm,
    int32_t sample_count,
    int32_t channels,
    double sample_rate,
    double low_db,
    double mid_db,
    double high_db);

TDOCUT_API double CoreEngine_ComputeStabilizeZoom(int32_t stabilize_level);

TDOCUT_API double CoreEngine_EstimateFlickerDelta(
    const uint8_t* frame_a,
    const uint8_t* frame_b,
    int32_t width,
    int32_t height);

TDOCUT_API TdoMotifFrameMetrics CoreEngine_ComputeMotifMetrics(double local_time_sec, double duration_sec);
TDOCUT_API double CoreEngine_ComputeLufsGainScalar(double measured_lufs, double target_lufs);
TDOCUT_API double CoreEngine_AlignSfxStartToImpact(double impact_time_sec, double peak_offset_sec);

TDOCUT_API int32_t CoreEngine_ApplyDeterministicGrain(
    uint8_t* rgba,
    int32_t width,
    int32_t height,
    double amount_0_to_100,
    int32_t frame_seed);

TDOCUT_API int32_t CoreEngine_ApplyAlphaEdgeFeather(
    uint8_t* rgba,
    int32_t width,
    int32_t height,
    double soft_low,
    double soft_high);

TDOCUT_API uint64_t CoreEngine_ComputeClipHash64(
    const char* clip_id,
    int32_t track_index,
    double start_time,
    double duration,
    double speed,
    double volume);

TDOCUT_API TdoVideoScopeSummary CoreEngine_AnalyzeRgbaScopes(
    const uint8_t* rgba,
    int32_t width,
    int32_t height,
    uint32_t* out_luma_hist_256);

TDOCUT_API int32_t CoreEngine_UnblackenRgba(
    uint8_t* rgba,
    int32_t width,
    int32_t height,
    double luma_threshold,
    double radial_feather);

TDOCUT_API int32_t CoreEngine_CompositeScreenRgba(
    uint8_t* dst_rgba,
    const uint8_t* src_rgba,
    int32_t width,
    int32_t height,
    double opacity);

TDOCUT_API void CoreEngine_FreeBuffer(void* ptr);

}  // extern "C"

#endif  // TDOCUT_CORE_ENGINE_HPP
