# TDO-CUT Audio Mastering & Color Grading

TDO-CUT implements pure, deterministic DSP and pixel-math modules in `src/utils/` (usable in Web Workers, Node tests, and main UI) alongside matching C++20 headers in `native/cpp/`.

## 1. Audio Mastering & DSP (`src/utils/audioMastering.ts` & `src/utils/webAudioSynthesizer.ts`)

`audioMastering.ts` operates on `Float32Array` PCM buffers with zero DOM or Node-FS dependencies:

- **Level & Gain Utilities**: `dbToLinear()`, `linearToDb()`, and `computePeakDbfs()` (`20 * log10(max |x|)`).
- **RBJ Biquad EQ**: `computeBiquadLowShelfCoeffs()` and Direct Form II Transposed `applyBiquadFilter()` for mono/multichannel PCM. Real-time Web Audio playback uses `connectAudioDspChain()` and `AUDIO_EQ_PRESETS` in `webAudioSynthesizer.ts`.
- **ITU-R BS.1770-4 Loudness (`measureIntegratedLufsApprox` & `normalizePcmToTargetLufs`)**:
  - Two-stage K-weighting (`+4 dB` high-shelf pre-filter at ~1682 Hz + RLB high-pass at ~38.14 Hz).
  - 400 ms overlapping blocks (100 ms hop) with `-70 LUFS` absolute and `-10 LU` relative dual gating.
  - `normalizePcmToTargetLufs()` targets `-14` (default), `-16`, or `-23` LUFS with bounded gain (`[-24, +24] dB`) and limiting.
- **Soft-Knee Brickwall Limiter (`applySoftClipLimiter`)**: Smooth `tanh` saturation above threshold (`ceilingDbfs = -1.0`, `kneeDb = 3.0`) preserving `C1` continuity.
- **Fade Envelopes (`applyFadeEnvelope`)**: Supports `'linear'`, `'equal_power'`, and `'scurve'` curves.
- **Dialogue Auto-Ducking (`applyDialogueDuckingEnvelope`)**: Sidechain-style music attenuation over speech intervals (defaults: `duckDepthDb = -12`, `attackSec = 0.08`, `releaseSec = 0.35`, `lookaheadSec = 0.04`).
- **SFX Synthesis & WAV Encoding (`webAudioSynthesizer.ts`)**: `SFX_LIBRARY`, `synthesizeSamples()`, `alignSfxStartToImpactTime()`, and `encodeAudioBufferToWavBlob()`.

---

## 2. Color Grading & `.cube` 3D LUTs (`src/utils/lutPresets.ts` & `src/utils/canvasEffects.ts`)

### `.cube` 3D LUT Engine (`lutPresets.ts`)

- **`parseCube3dLut(cubeText)`**: Parses standard `.cube` tables (`TITLE`, `LUT_3D_SIZE` 2..65, `DOMAIN_MIN`, `DOMAIN_MAX`) and validates `size^3` RGB triplets.
- **`sampleCubeLutTrilinear(lut, r, g, b, intensity)`**: 8-corner trilinear interpolation with intensity blending.
- **`buildNamedCubeLut(presetId, size)` & `applyCubeLutToRgba(rgba, lut, intensity)`**: Generates `.cube` text from built-in `FILM_LUT_PRESETS` and applies LUTs to RGBA pixel buffers.
- **Built-in `FILM_LUT_PRESETS`**:
  - `teal_orange` (*Teal & Orange Blockbuster*)
  - `kodak_2383` (*Kodak 2383 Print Film*)
  - `fuji_velvia` (*Fuji Velvia 50 Slide*)
  - `noir_silver` (*Noir Silver Halide B&W*)
  - `warm_vlog` (*Warm Daylight Vlog*)

### Canvas Color & Compositing (`canvasEffects.ts`)

- `applyColorGradingToRgbaBuffer()` & `applySelectiveColorGradingToOffscreenCanvas()` (8-channel selective HSL, 3-way lift/gamma/gain, luma curves).
- `applyBeautyRetouchToOffscreenCanvas()`, `drawFilmGrainOverlay()`, `renderColorAndVignetteOverlays()`.
- `computeSplitCompareClipRect()` / `applySplitBeforeAfterClip()` for interactive Before/After split grading preview.
- `computeStabilizeCropScale()`, `applyPipRoundedCornerClip()`, `drawPipBorderOutline()`.

---

## 3. Chroma Key & Color Scopes

### Chroma Key (`src/utils/chromaKeyMath.ts`)

- `parseKeyColor()`, `rgbToHsl()`, `rgbToYCbCr()`, `computeChromaAlphaPixel()`.
- `suppressGreenSpillRgba()` and `applyChromaKeyRgba()` for clean green/blue screen keying with edge feathering and spill removal.

### Color Scopes (`src/utils/colorScopes.ts`)

- `analyzeFrameColorScopes()` computes per-channel **Histogram**, **RGB Parade**, **Rec.709 Vectorscope** (`rgbToRec709VectorCoord`, `getRec709VectorscopeTargets`, `SKIN_TONE_LINE_DEG = 123`), and **Clipping Warnings** (`'none' | 'warning' | 'critical'`).

---

## 4. Native C++20 DSP Parity

Corresponding header-only C++20 implementations in `native/cpp/`:
- `tdocut_audio_dsp.hpp` (`tdocut::audio`)
- `tdocut_lut_loader.hpp` (`tdocut::lut`)
- `tdocut_color_spaces.hpp` (`tdocut::color`)
- `tdocut_chroma_key.hpp` (`tdocut::chroma`)
- `tdocut_waveform_peaks.hpp` (`tdocut::waveform`)
