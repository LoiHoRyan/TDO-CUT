#include <cmath>
#include <cstddef>
#include <cstdint>
#include <iostream>
#include <vector>

#include "tdocut_core_engine.hpp"

#define TDO_CHECK(cond)                                                          \
  do {                                                                           \
    if (!(cond)) {                                                               \
      std::cerr << "FAIL: " << #cond << " (line " << __LINE__ << ")\n";          \
      return 1;                                                                  \
    }                                                                            \
  } while (false)

int main() {
  TDO_CHECK(CoreEngine_InitGpuContext(1920, 1080, 60.0) == 1);
  TDO_CHECK(CoreEngine_InitGpuContext(0, 1080, 60.0) == 0);
  CoreEngine_SeekPlayhead(12.5);

  const TdoCropPayload validCrop{0.1, 0.1, 0.8, 0.8};
  const TdoCropPayload badCrop{0.0, 0.0, 0.0, 0.8};
  TDO_CHECK(CoreEngine_UpdateClipCrop("clip-1", validCrop) == 1);
  TDO_CHECK(CoreEngine_UpdateClipCrop("clip-1", badCrop) == 0);
  TDO_CHECK(CoreEngine_UpdateClipCrop(nullptr, validCrop) == 0);

  const auto m = CoreEngine_ComputeMotifMetrics(2.5, 5.0);
  TDO_CHECK(std::abs(m.progress - 0.5) < 1e-6);
  TDO_CHECK(m.eased_progress > 0.85);
  TDO_CHECK(m.pct == 50);

  const double lufsGain = CoreEngine_ComputeLufsGainScalar(-20.0, -14.0);
  TDO_CHECK(lufsGain > 1.9 && lufsGain < 2.05);

  const double cueStart = CoreEngine_AlignSfxStartToImpact(5.0, 2.35);
  TDO_CHECK(std::abs(cueStart - 2.65) < 1e-6);

  // Scene cut & flicker delta
  std::vector<uint8_t> frameDark(16 * 16 * 4, 20);
  std::vector<uint8_t> frameBright(16 * 16 * 4, 220);
  TDO_CHECK(CoreEngine_DetectSceneCutHistogram(frameDark.data(), frameDark.data(), 16, 16) < 1e-6);
  TDO_CHECK(CoreEngine_DetectSceneCutHistogram(frameDark.data(), frameBright.data(), 16, 16) > 0.9);
  TDO_CHECK(CoreEngine_EstimateFlickerDelta(frameDark.data(), frameBright.data(), 16, 16) > 190.0);

  // Chroma key green screen
  std::vector<uint8_t> greenFrame(4 * 4 * 4, 0);
  for (std::size_t i = 0; i < greenFrame.size(); i += 4) {
    greenFrame[i] = 20;
    greenFrame[i + 1] = 220;
    greenFrame[i + 2] = 20;
    greenFrame[i + 3] = 255;
  }
  TDO_CHECK(CoreEngine_ApplyChromaKeyRgba(greenFrame.data(), 4, 4, 0, 50) == 1);
  TDO_CHECK(greenFrame[3] == 0);

  // Alpha feather & deterministic grain
  std::vector<uint8_t> rgba(16 * 16 * 4, 128);
  rgba[3] = 20;
  rgba[7] = 190;
  TDO_CHECK(CoreEngine_ApplyAlphaEdgeFeather(rgba.data(), 16, 16, 30.0, 220.0) == 1);
  TDO_CHECK(rgba[3] == 0);
  TDO_CHECK(CoreEngine_ApplyDeterministicGrain(rgba.data(), 16, 16, 40.0, 12) == 1);

  // Color grade RGBA (neutral vs warmth + exposure)
  std::vector<uint8_t> gradeBuf{100, 100, 100, 255, 100, 100, 100, 255};
  TDO_CHECK(CoreEngine_ApplyColorGradeRgba(gradeBuf.data(), 2, 1, 0.0, 0.0, 0.0, 0.0, 0.0) == 1);
  TDO_CHECK(gradeBuf[0] == 100 && gradeBuf[1] == 100 && gradeBuf[2] == 100 && gradeBuf[3] == 255);
  TDO_CHECK(CoreEngine_ApplyColorGradeRgba(gradeBuf.data(), 2, 1, 0.0, 0.0, 0.0, 80.0, 0.5) == 1);
  TDO_CHECK(gradeBuf[0] > gradeBuf[2]);
  TDO_CHECK(gradeBuf[3] == 255);

  // Separable box blur & sharpen
  std::vector<uint8_t> blurBuf(8 * 8 * 4, 0);
  for (int y = 0; y < 8; ++y) {
    for (int x = 4; x < 8; ++x) {
      const std::size_t off = static_cast<std::size_t>(y * 8 + x) * 4;
      blurBuf[off] = 200;
      blurBuf[off + 1] = 200;
      blurBuf[off + 2] = 200;
      blurBuf[off + 3] = 255;
    }
  }
  TDO_CHECK(CoreEngine_ApplyBoxBlurRgba(blurBuf.data(), 8, 8, 1) == 1);
  TDO_CHECK(blurBuf[(3 * 8 + 3) * 4] > 0 && blurBuf[(3 * 8 + 3) * 4] < 200);
  const double lapBefore = CoreEngine_ComputeLaplacianSharpness(blurBuf.data(), 8, 8);
  TDO_CHECK(CoreEngine_ApplySharpenRgba(blurBuf.data(), 8, 8, 80.0) == 1);
  const double lapAfter = CoreEngine_ComputeLaplacianSharpness(blurBuf.data(), 8, 8);
  TDO_CHECK(lapAfter > lapBefore);

  // Full .cube 3D LUT parsing + trilinear interpolation (interior & boundary)
  const char* kCubeLut =
      "TITLE \"WarmInvertTest\"\n"
      "LUT_3D_SIZE 2\n"
      "DOMAIN_MIN 0.0 0.0 0.0\n"
      "DOMAIN_MAX 1.0 1.0 1.0\n"
      "0.0 0.0 0.0\n"
      "1.0 0.2 0.0\n"
      "0.0 1.0 0.0\n"
      "1.0 1.0 0.2\n"
      "0.0 0.0 0.8\n"
      "1.0 0.2 0.8\n"
      "0.0 1.0 0.8\n"
      "1.0 1.0 0.8\n";
  const TdoCubeLutSummary lutSummary = CoreEngine_ParseCubeLut(kCubeLut);
  TDO_CHECK(lutSummary.valid == 1 && lutSummary.lut_size == 2 && lutSummary.entry_count == 8);
  std::vector<uint8_t> lutImg{128, 128, 255, 255, 128, 128, 128, 255};
  TDO_CHECK(CoreEngine_ApplyFullCubeLutRgba(lutImg.data(), 2, 1, kCubeLut, 1.0) == 1);
  TDO_CHECK(lutImg[2] <= 210);
  TDO_CHECK(lutImg[6] > 90 && lutImg[6] < 130);

  // Stereo biquad EQ: channel 0 has 120Hz tone, channel 1 is silence -> channel 1 must remain 0.0f!
  std::vector<float> stereoPcm(256 * 2, 0.0f);
  for (std::size_t f = 0; f < 256; ++f) {
    stereoPcm[f * 2] = 0.25f * std::sin(2.0f * 3.14159265f * 120.0f * static_cast<float>(f) / 48000.0f);
    stereoPcm[f * 2 + 1] = 0.0f;
  }
  const double rmsBefore = CoreEngine_ComputeRmsDbfs(stereoPcm.data(), static_cast<int32_t>(stereoPcm.size()));
  TDO_CHECK(CoreEngine_ApplyBiquadEq3Band(
                stereoPcm.data(), static_cast<int32_t>(stereoPcm.size()), 2, 48000.0, 6.0, 0.0, 0.0) == 1);
  for (std::size_t f = 0; f < 256; ++f) {
    TDO_CHECK(std::abs(stereoPcm[f * 2 + 1]) < 1e-6f);
  }
  const double rmsAfter = CoreEngine_ComputeRmsDbfs(stereoPcm.data(), static_cast<int32_t>(stereoPcm.size()));
  TDO_CHECK(rmsAfter > rmsBefore);

  // Buffer clone/free + hash + stabilize zoom
  uint8_t* cloned = CoreEngine_CloneBuffer(gradeBuf.data(), static_cast<int32_t>(gradeBuf.size()));
  TDO_CHECK(cloned != nullptr);
  CoreEngine_FreeBuffer(cloned);
  TDO_CHECK(std::abs(CoreEngine_ComputeStabilizeZoom(3) - 1.12) < 1e-6);

  const uint64_t h1 = CoreEngine_ComputeClipHash64("c1", 0, 0.0, 4.0, 1.0, 100.0);
  const uint64_t h2 = CoreEngine_ComputeClipHash64("c1", 0, 0.0, 4.5, 1.0, 100.0);
  TDO_CHECK(h1 != h2);

  std::cout << "tdocut_cpp_selftest passed all assertions.\n";
  return 0;
}
