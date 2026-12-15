#include <cassert>
#include <cmath>
#include <cstdint>
#include <iostream>
#include <vector>
#include "tdocut_core_engine.hpp"

int main() {
  assert(CoreEngine_InitGpuContext(1920, 1080, 60.0) == 1);

  const auto m = CoreEngine_ComputeMotifMetrics(2.5, 5.0);
  assert(std::abs(m.progress - 0.5) < 1e-6);
  assert(m.eased_progress > 0.85);
  assert(m.pct == 50);

  const double lufsGain = CoreEngine_ComputeLufsGainScalar(-20.0, -14.0);
  assert(lufsGain > 1.9 && lufsGain < 2.05);

  const double cueStart = CoreEngine_AlignSfxStartToImpact(5.0, 2.35);
  assert(std::abs(cueStart - 2.65) < 1e-6);

  std::vector<uint8_t> rgba(16 * 16 * 4, 128);
  rgba[3] = 20;
  rgba[7] = 190;
  assert(CoreEngine_ApplyAlphaEdgeFeather(rgba.data(), 16, 16, 30.0, 220.0) == 1);
  assert(rgba[3] == 0);
  assert(CoreEngine_ApplyDeterministicGrain(rgba.data(), 16, 16, 40.0, 12) == 1);

  const uint64_t h1 = CoreEngine_ComputeClipHash64("c1", 0, 0.0, 4.0, 1.0, 100.0);
  const uint64_t h2 = CoreEngine_ComputeClipHash64("c1", 0, 0.0, 4.5, 1.0, 100.0);
  assert(h1 != h2);

  std::cout << "tdocut_cpp_selftest passed all assertions.\n";
  return 0;
}
