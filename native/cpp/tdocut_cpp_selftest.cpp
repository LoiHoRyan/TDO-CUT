#include <cmath>
#include <cstddef>
#include <cstdint>
#include <iostream>
#include <limits>
#include <string>
#include <vector>

#include "tdocut_audio_dsp.hpp"
#include "tdocut_chroma_key.hpp"
#include "tdocut_color_spaces.hpp"
#include "tdocut_core_engine.hpp"
#include "tdocut_keyframe_math.hpp"
#include "tdocut_lut_loader.hpp"
#include "tdocut_timecode.hpp"
#include "tdocut_transition_blend.hpp"
#include "tdocut_video_scopes.hpp"
#include "tdocut_waveform_peaks.hpp"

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

  // 1) Timecode SMPTE (24/25/29.97 DF/30/50/60) & sample alignment
  {
    using namespace tdocut::timecode;
    TDO_CHECK(format_timecode(0, TimecodeRate::Fps24) == "00:00:00:00");
    TDO_CHECK(format_timecode(25, TimecodeRate::Fps25) == "00:00:01:00");
    TDO_CHECK(format_timecode(60, TimecodeRate::Fps60) == "00:00:01:00");
    TDO_CHECK(format_timecode(1799, TimecodeRate::Fps29_97_DF) == "00:00:59;29");
    TDO_CHECK(format_timecode(1800, TimecodeRate::Fps29_97_DF) == "00:01:00;02");
    TDO_CHECK(format_timecode(17981, TimecodeRate::Fps29_97_DF) == "00:09:59;29");
    TDO_CHECK(format_timecode(17982, TimecodeRate::Fps29_97_DF) == "00:10:00;00");

    const auto parsedDf = parse_timecode("00:01:00;02", TimecodeRate::Fps29_97_DF);
    TDO_CHECK(parsedDf.has_value());
    TDO_CHECK(smpte_to_frame(*parsedDf, TimecodeRate::Fps29_97_DF) == 1800);
    TDO_CHECK(!parse_timecode("00:01:00;00", TimecodeRate::Fps29_97_DF).has_value());

    const int64_t us24 = frames_to_microseconds(24, TimecodeRate::Fps24);
    TDO_CHECK(us24 == 1'000'000LL);
    TDO_CHECK(microseconds_to_frames(us24, TimecodeRate::Fps24) == 24);
    TDO_CHECK(std::abs(frames_to_seconds(50, TimecodeRate::Fps50) - 1.0) < 1e-9);
    TDO_CHECK(seconds_to_frames(2.0, TimecodeRate::Fps30) == 60);
    TDO_CHECK(samples_in_video_frame(0, TimecodeRate::Fps24, 48000) == 2000);
    const int64_t dfSamples = samples_in_video_frame(0, TimecodeRate::Fps29_97_DF, 48000);
    TDO_CHECK(dfSamples == 1601 || dfSamples == 1602);
    TDO_CHECK(snap_sample_to_frame_boundary(2010, TimecodeRate::Fps24, 48000) == 2000);
  }

  // 2) Keyframe math (CubicBezier, Hermite, Spring, EaseInOut, KeyframeTrack)
  {
    using namespace tdocut::keyframe;
    const CubicBezierControl clampedBezier = CubicBezierControl{-0.4, 0.2, 1.5, 0.8}.clamped();
    TDO_CHECK(clampedBezier.x1 == 0.0 && clampedBezier.x2 == 1.0);
    TDO_CHECK(std::abs(eval_cubic_bezier(0.5, CubicBezierControl{0.25, 0.25, 0.75, 0.75}) - 0.5) < 1e-5);
    TDO_CHECK(std::abs(eval_ease_in_out(0.5) - 0.5) < 1e-9);
    TDO_CHECK(eval_ease_in_out(0.25) < 0.25 && eval_ease_in_out(0.75) > 0.75);
    TDO_CHECK(std::abs(eval_hermite(10.0, 0.0, 20.0, 0.0, 0.5) - 15.0) < 1e-9);
    TDO_CHECK(eval_spring_eased(0.0, 1.0, SpringParams{}) == 0.0);
    TDO_CHECK(eval_spring_eased(1.0, 1.0, SpringParams{}) == 1.0);
    TDO_CHECK(eval_spring_response(0.25, SpringParams{220.0, 10.0, 1.0, 0.0}) > 0.5);

    KeyframeTrack track;
    track.insert_or_assign(Keyframe{2.0, 100.0, InterpMode::EaseInOut});
    track.insert_or_assign(Keyframe{0.0, 0.0, InterpMode::CubicBezier, CubicBezierControl{0.42, 0.0, 0.58, 1.0}});
    track.insert_or_assign(Keyframe{4.0, 200.0, InterpMode::Spring});
    TDO_CHECK(track.size() == 3);
    TDO_CHECK(std::abs(track.evaluate(-1.0) - 0.0) < 1e-9);
    TDO_CHECK(std::abs(track.evaluate(1.0) - 50.0) < 1e-4);
    TDO_CHECK(track.evaluate_clamped(3.0, 0.0, 150.0) <= 150.0);
  }

  // 3) Pixel transition blend kernels (RGBA8 & float32)
  {
    using namespace tdocut::transition;
    constexpr int kW = 8;
    constexpr int kH = 4;
    std::vector<uint8_t> srcA(kW * kH * 4, 0);
    std::vector<uint8_t> srcB(kW * kH * 4, 0);
    std::vector<uint8_t> dst(kW * kH * 4, 0);
    for (std::size_t i = 0; i < srcA.size(); i += 4) {
      srcA[i] = 20;
      srcA[i + 1] = 40;
      srcA[i + 2] = 60;
      srcA[i + 3] = 255;
      srcB[i] = 220;
      srcB[i + 1] = 200;
      srcB[i + 2] = 180;
      srcB[i + 3] = 255;
    }

    TransitionParams tp{};
    tp.kind = TransitionKind::Crossfade;
    tp.progress = 0.5;
    TDO_CHECK(apply_transition_rgba8(srcA.data(), srcB.data(), dst.data(), kW, kH, tp));
    TDO_CHECK(dst[0] == 120 && dst[1] == 120 && dst[2] == 120);

    tp.kind = TransitionKind::AdditiveFlash;
    tp.flash_intensity = 0.5;
    TDO_CHECK(apply_transition_rgba8(srcA.data(), srcB.data(), dst.data(), kW, kH, tp));
    TDO_CHECK(dst[0] > 180);

    tp.kind = TransitionKind::WipeHorizontal;
    tp.softness = 0.05;
    TDO_CHECK(apply_transition_rgba8(srcA.data(), srcB.data(), dst.data(), kW, kH, tp));
    TDO_CHECK(dst[0] > 200 && dst[(kW - 1) * 4] < 40);

    tp.kind = TransitionKind::RadialIris;
    TDO_CHECK(apply_transition_rgba8(srcA.data(), srcB.data(), dst.data(), kW, kH, tp));
    TDO_CHECK(dst[(2 * kW + 4) * 4] > dst[0]);

    tp.kind = TransitionKind::ZoomBlurMix;
    std::vector<float> fA(kW * kH * 4, 0.2F);
    std::vector<float> fB(kW * kH * 4, 0.8F);
    std::vector<float> fDst(kW * kH * 4, 0.0F);
    TDO_CHECK(apply_transition_f32(fA.data(), fB.data(), fDst.data(), kW, kH, tp));
    TDO_CHECK(std::abs(fDst[0] - 0.5F) < 1e-4F);
  }

  // 4) YCbCr chroma key, matte feathering & spill suppression
  {
    using namespace tdocut::chroma;
    const YCbCrSample greenKey = rgb_u8_to_ycbcr_rec709(0, 255, 0);
    const YCbCrSample greenSample = rgb_u8_to_ycbcr_rec709(25, 220, 30);
    const YCbCrSample skinSample = rgb_u8_to_ycbcr_rec709(210, 155, 130);
    TDO_CHECK(eval_chroma_distance(greenSample, greenKey) < eval_chroma_distance(skinSample, greenKey));
    TDO_CHECK(eval_matte_alpha(0.10, 0.20, 0.10) == 0.0);
    TDO_CHECK(eval_matte_alpha(0.35, 0.20, 0.10) == 1.0);

    double sr = 0.3, sg = 0.85, sb = 0.3;
    suppress_spill_rgb(sr, sg, sb, KeyScreenColor::Green, 1.0);
    TDO_CHECK(std::abs(sg - 0.3) < 1e-6);

    std::vector<uint8_t> ckBuf(4 * 4 * 4, 0);
    for (int y = 0; y < 4; ++y) {
      for (int x = 0; x < 4; ++x) {
        const std::size_t off = static_cast<std::size_t>(y * 4 + x) * 4;
        if (x < 2) {
          ckBuf[off] = 15;
          ckBuf[off + 1] = 230;
          ckBuf[off + 2] = 20;
        } else {
          ckBuf[off] = 200;
          ckBuf[off + 1] = 140;
          ckBuf[off + 2] = 120;
        }
        ckBuf[off + 3] = 255;
      }
    }
    ChromaKeyConfig cfg{};
    cfg.screen = KeyScreenColor::Green;
    TDO_CHECK(apply_chroma_key_rgba(ckBuf.data(), 4, 4, cfg));
    TDO_CHECK(ckBuf[3] == 0);
    TDO_CHECK(ckBuf[(0 * 4 + 3) * 4 + 3] == 255);
  }

  // 5) Color spaces (sRGB/Rec.709/Rec.2020), lift/gamma/gain & highlight roll-off
  {
    using namespace tdocut::color;
    const double srgbLin = srgb_to_linear(0.5);
    TDO_CHECK(std::abs(linear_to_srgb(srgbLin) - 0.5) < 1e-9);
    const double r709Lin = rec709_to_linear(0.5);
    TDO_CHECK(std::abs(linear_to_rec709(r709Lin) - 0.5) < 1e-9);
    const double r2020Lin = rec2020_to_linear(0.5);
    TDO_CHECK(std::abs(linear_to_rec2020(r2020Lin) - 0.5) < 1e-9);

    const Rgb3 c709{0.4, 0.25, 0.1};
    const Rgb3 back709 = rec2020_linear_to_rec709_linear(rec709_linear_to_rec2020_linear(c709));
    TDO_CHECK(std::abs(back709.r - c709.r) < 1e-4 && std::abs(back709.b - c709.b) < 1e-4);

    TDO_CHECK(std::abs(apply_highlight_rolloff(0.5, 0.75, 1.0) - 0.5) < 1e-9);
    TDO_CHECK(apply_highlight_rolloff(4.0, 0.75, 1.0) < 1.0);

    LiftGammaGain lgg{};
    lgg.lift = {0.05, 0.0, 0.0};
    lgg.gamma = {1.0, 1.2, 1.0};
    lgg.gain = {1.1, 1.0, 0.9};
    const Rgb3 graded = apply_lift_gamma_gain(Rgb3{0.5, 0.5, 0.5}, lgg);
    TDO_CHECK(graded.r > graded.b);

    std::vector<uint8_t> gradePixels{128, 128, 128, 255};
    TDO_CHECK(apply_grade_rgba8(gradePixels.data(), 1, lgg));
    TDO_CHECK(gradePixels[0] > gradePixels[2]);
  }

  // 6) Waveform peak downsampler, dBFS, silence & transient detectors
  {
    using namespace tdocut::waveform;
    TDO_CHECK(std::abs(linear_to_dbfs(0.5) - (-6.0205999)) < 1e-3);
    TDO_CHECK(linear_to_dbfs(0.0) == kSilenceDbfs);
    TDO_CHECK(std::abs(dbfs_to_linear(-6.0205999) - 0.5) < 1e-4);

    // 1.0 second @ 8000 Hz mono: 0.5s silence, then impulse transient at 0.5s, then steady tone
    constexpr double kSr = 8000.0;
    std::vector<float> audio(8000, 0.0F);
    for (std::size_t i = 4000; i < 4064; ++i) {
      audio[i] = 0.9F;
    }
    for (std::size_t i = 4064; i < 8000; ++i) {
      audio[i] = 0.25F * std::sin(2.0F * 3.14159265F * 440.0F * static_cast<float>(i) / 8000.0F);
    }

    const auto bins = downsample_peaks(audio.data(), audio.size(), 1, 8, 0);
    TDO_CHECK(bins.size() == 8);
    TDO_CHECK(bins[0].peak_abs < 1e-6F);
    TDO_CHECK(std::abs(bins[4].max_val - 0.9F) < 1e-4F);

    const auto silences = detect_silence_segments(audio.data(), audio.size(), 1, kSr);
    TDO_CHECK(silences.size() == 1);
    TDO_CHECK(silences[0].start_frame == 0 && silences[0].end_sec >= 0.45);

    const auto transients = detect_transients(audio.data(), audio.size(), 1, kSr);
    TDO_CHECK(!transients.empty());
    TDO_CHECK(transients[0].frame_index >= 3950 && transients[0].frame_index <= 4100);
  }

  // 7) Frame-aligned equal split planner
  {
    using namespace tdocut::timecode;
    const auto splits = compute_equal_split_segments(0.0, 28.5, 10);
    TDO_CHECK(splits.size() == 10);
    double sum_dur = 0.0;
    for (const auto& seg : splits) {
      sum_dur += seg.duration_sec;
    }
    TDO_CHECK(std::abs(sum_dur - 28.5) < 0.05);

    const std::vector<ClipInterval> overlapping{
        {0, 0, 0.0, 3.0},
        {1, 0, 2.5, 2.0},
        {2, 2, 1.0, 1.5},
        {3, 2, 2.0, 1.0},
    };
    const auto resolved = resolve_track_overlaps(overlapping, 0.05);
    TDO_CHECK(resolved.size() == 4);
    TDO_CHECK(resolved[0].track_index == 0 && std::abs(resolved[1].start_sec - 3.05) < 1e-6);
    TDO_CHECK(resolved[2].track_index == 2 && std::abs(resolved[3].start_sec - 2.55) < 1e-6);
  }

  // 8) Audio DSP (K-weighting LUFS, soft limiter, non-finite RMS guard) & 3D LUT loader
  {
    using namespace tdocut::audio;
    std::vector<float> sine(48000, 0.0F);
    for (std::size_t i = 0; i < sine.size(); ++i) {
      sine[i] = 0.5F * std::sin(2.0F * 3.14159265F * 997.0F * static_cast<float>(i) / 48000.0F);
    }
    KWeightingFilterBank kw(1, 48000.0);
    const double lufs = kw.measure_integrated_lufs(sine.data(), sine.size());
    TDO_CHECK(std::isfinite(lufs) && lufs > -16.0 && lufs < -3.0);

    std::vector<float> nanPcm{0.5F, std::numeric_limits<float>::quiet_NaN(), -0.5F};
    const double safeRms = CoreEngine_ComputeRmsDbfs(nanPcm.data(), static_cast<int32_t>(nanPcm.size()));
    TDO_CHECK(std::isfinite(safeRms) && safeRms > -10.0 && safeRms <= 0.0);

    std::vector<float> hot{1.8F, -1.8F};
    soft_limit_interleaved(hot.data(), 2, 1);
    TDO_CHECK(std::abs(hot[0]) <= 0.99F && std::abs(hot[1]) <= 0.99F);

    const std::string badLut = "LUT_3D_SIZE 2\n0 0 0\n1 1 1\n";
    TDO_CHECK(CoreEngine_ParseCubeLut(badLut.c_str()).valid == 0);

    const std::string identityLut =
        "LUT_3D_SIZE 2\n"
        "0 0 0\n1 0 0\n0 1 0\n1 1 0\n"
        "0 0 1\n1 0 1\n0 1 1\n1 1 1\n";
    const auto parsedLut = tdocut::lut::parse_cube_lut(identityLut);
    TDO_CHECK(parsedLut.ok);
    const auto sampled = parsedLut.lut.sample_tetrahedral(0.25, 0.5, 0.75);
    TDO_CHECK(std::abs(sampled.r - 0.25) < 1e-6 && std::abs(sampled.b - 0.75) < 1e-6);
  }

  // 9) RGBA Video Scopes & Broadcast Clipping Analyzer (C++ header + C ABI)
  {
    std::vector<uint8_t> rgba{
        128, 128, 128, 255,
        128, 128, 128, 255,
        255, 255, 255, 255,
        4, 4, 4, 255,
    };
    uint32_t lumaHist[256] = {0};
    const TdoVideoScopeSummary scope = CoreEngine_AnalyzeRgbaScopes(rgba.data(), 2, 2, lumaHist);
    TDO_CHECK(scope.valid == 1);
    TDO_CHECK(scope.pixel_count == 4);
    TDO_CHECK(std::abs(scope.broadcast_legal_pct - 50.0) < 1e-3);
    TDO_CHECK(std::abs(scope.clipped_white_pct - 25.0) < 1e-3);
    TDO_CHECK(std::abs(scope.crushed_black_pct - 25.0) < 1e-3);
    TDO_CHECK(lumaHist[128] == 2);

    const auto parade = tdocut::scopes::compute_rgb_parade(rgba.data(), 2, 2, 2);
    TDO_CHECK(parade.size() == 2);
    TDO_CHECK(parade[0].r_min == 128 && parade[0].r_max == 255);
  }

  // 10) VFX Unblacken Alpha Extraction & Screen Composite
  {
    std::vector<uint8_t> fx(4 * 4 * 4, 0);
    // Center bright orange pixel + edge black pixel (originally opaque alpha=255)
    for (int i = 0; i < 16; ++i) {
      fx[static_cast<std::size_t>(i) * 4 + 3] = 255;
    }
    const std::size_t centerIdx = (1 * 4 + 1) * 4;
    fx[centerIdx] = 255;
    fx[centerIdx + 1] = 128;
    fx[centerIdx + 2] = 0;

    TDO_CHECK(CoreEngine_UnblackenRgba(fx.data(), 4, 4, 0.012, 0.5) == 1);
    TDO_CHECK(fx[3] == 0);  // Corner black pixel becomes transparent
    TDO_CHECK(fx[centerIdx + 3] > 200);

    std::vector<uint8_t> dst(4 * 4 * 4, 128);
    for (int i = 0; i < 16; ++i) dst[static_cast<std::size_t>(i) * 4 + 3] = 255;
    TDO_CHECK(CoreEngine_CompositeScreenRgba(dst.data(), fx.data(), 4, 4, 1.0) == 1);
    TDO_CHECK(dst[0] == 128);  // Transparent pixel leaves base untouched
    TDO_CHECK(dst[centerIdx] > 220);  // Screened bright orange lifts red channel
  }

  std::cout << "tdocut_cpp_selftest passed all assertions.\n";
  return 0;
}
