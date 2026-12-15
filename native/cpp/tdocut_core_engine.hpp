#pragma once

#include <cstdint>

#if defined(_WIN32)
#define TDOCUT_API __declspec(dllexport)
#else
#define TDOCUT_API __attribute__((visibility("default")))
#endif

extern "C" {

struct TdoMotifFrameMetrics {
  double progress;
  double eased_progress;
  double remaining_sec;
  int32_t pct;
};

TDOCUT_API int32_t CoreEngine_InitGpuContext(int32_t width, int32_t height, double fps);
TDOCUT_API TdoMotifFrameMetrics CoreEngine_ComputeMotifMetrics(double local_time_sec, double duration_sec);
TDOCUT_API double CoreEngine_ComputeLufsGainScalar(double measured_lufs, double target_lufs);
TDOCUT_API double CoreEngine_AlignSfxStartToImpact(double impact_time_sec, double peak_offset_sec);
TDOCUT_API int32_t CoreEngine_ApplyDeterministicGrain(
    uint8_t* rgba, int32_t width, int32_t height, double amount_0_to_100, int32_t frame_seed);
TDOCUT_API int32_t CoreEngine_ApplyAlphaEdgeFeather(
    uint8_t* rgba, int32_t width, int32_t height, double soft_low, double soft_high);
TDOCUT_API uint64_t CoreEngine_ComputeClipHash64(
    const char* clip_id, int32_t track_index, double start_time, double duration, double speed, double volume);
TDOCUT_API void CoreEngine_FreeBuffer(void* ptr);

}  // extern "C"
