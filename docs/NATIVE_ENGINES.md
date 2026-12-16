# TDO-CUT Native & Companion Engines

TDO-CUT includes three optional local companion stacks excluded from Vite/Vercel cloud bundles so browser deployments remain zero-dependency.

## 1. C++20 Core Engine (`native/cpp/`)

Built with CMake (`cmake_minimum_required(VERSION 3.16)`, `CMAKE_CXX_STANDARD 20`). Defines shared library target `tdocut_core_engine` and test executable `tdocut_cpp_selftest`.

### C ABI Exports (`tdocut_core_engine.hpp` / `.cpp`)

- **Structs**: `TdoCropPayload`, `TdoCubeLutSummary`, `TdoMotifFrameMetrics`
- **Functions**: `CoreEngine_InitGpuContext`, `CoreEngine_SeekPlayhead`, `CoreEngine_UpdateClipCrop`, `CoreEngine_DetectSceneCutHistogram`, `CoreEngine_ApplyChromaKeyRgba`, `CoreEngine_ParseCubeLut`, `CoreEngine_ComputeRmsDbfs`, `CoreEngine_CloneBuffer`, `CoreEngine_ComputeLaplacianSharpness`, `CoreEngine_ApplyCubeLutRgba`, `CoreEngine_ApplyFullCubeLutRgba`, `CoreEngine_ApplyColorGradeRgba`, `CoreEngine_ApplyBoxBlurRgba`, `CoreEngine_ApplySharpenRgba`, `CoreEngine_ApplyBiquadEq3Band`, `CoreEngine_ComputeStabilizeZoom`, `CoreEngine_EstimateFlickerDelta`, `CoreEngine_ComputeMotifMetrics`, `CoreEngine_ComputeLufsGainScalar`, `CoreEngine_AlignSfxStartToImpact`, `CoreEngine_ApplyDeterministicGrain`, `CoreEngine_ApplyAlphaEdgeFeather`, `CoreEngine_ComputeClipHash64`.

### Header-Only C++20 Modules

| Header | Namespace | Capabilities |
| --- | --- | --- |
| `tdocut_audio_dsp.hpp` | `tdocut::audio` | Soft limiter, RMS dBFS, biquad coefficients, `KWeightingFilterBank`, `compute_lufs_gain_scalar`, `StereoDucker` |
| `tdocut_lut_loader.hpp` | `tdocut::lut` | `.cube` 3D LUT parser (`CubeLut3D`) and trilinear sampling |
| `tdocut_timecode.hpp` | `tdocut::timecode` | SMPTE timecode formatting/parsing (`24`, `25`, `29.97 DF`, `30`, `50`, `60` fps) and frame/microsecond conversions |
| `tdocut_keyframe_math.hpp` | `tdocut::keyframe` | `InterpMode` (Cubic-Bezier, Hermite, Spring, EaseInOut) and `KeyframeTrack` evaluation |
| `tdocut_transition_blend.hpp` | `tdocut::transition` | Pixel transition kernels (crossfade, additive flash, horizontal/vertical wipe, radial iris, zoom blur mix) |
| `tdocut_chroma_key.hpp` | `tdocut::chroma` | Rec.709 YCbCr chroma distance, matte alpha feathering, and green/blue spill suppression |
| `tdocut_color_spaces.hpp` | `tdocut::color` | sRGB / Rec.709 / Rec.2020 linear/gamma transfers, highlight roll-off, and 3-way `LiftGammaGain` grading |
| `tdocut_waveform_peaks.hpp` | `tdocut::waveform` | Min/max/RMS `PeakBin` downsampling, `SilenceSegment` detection, and `TransientEvent` detection |

### Build & Test

```bash
cmake -S native/cpp -B native/cpp/build
cmake --build native/cpp/build --config Release
ctest --test-dir native/cpp/build -C Release --output-on-failure
```

---

## 2. C# .NET Host Bridge (`native/csharp/`)

Targets `net11.0` (`TdoCutHost.csproj`, namespace `TdoCut.DesktopHost`, `AllowUnsafeBlocks=false`).

### Modules

| File | Key Types | Purpose |
| --- | --- | --- |
| `HybridUiBridge.cs` | `NativeCppCoreInterop`, `HybridProjectValidator`, `FfmpegBatchLauncher`, `ManagedEdlExporter`, `HybridDiagnosticInspector`, `TimelineDiffCalculator`, `CaptionClauseBalancer` | P/Invoke interop with `tdocut_core_engine`, project validation, FFmpeg/ffprobe CLI generation, EDL/FCPXML/chapters export, timeline diff, and caption balancing |
| `ProjectBatchPlanner.cs` | `ProjectBatchPlanner` | Multi-clip batch render planning and issue checks |
| `TimecodeCalculator.cs` | `TimecodeCalculator` | NDF and 29.97 DF SMPTE timecode arithmetic, rounding modes, duration formatting |
| `SubtitleSerializer.cs` | `SubtitleSerializer` | SRT, WebVTT, and bilingual ASS serializer/parser with overlap sanitization |
| `MediaProbeParser.cs` | `MediaProbeParser` | Structured `ffprobe` JSON parser (rational FPS like `30000/1001`, rotation matrix, HDR10/HLG metadata) |
| `RenderPresetCatalog.cs` | `RenderPresetCatalog` | Delivery presets (`DeliveryPlatform`) and FFmpeg argument builder |
| `TimelineAuditReport.cs` | `TimelineAuditReport` | Audits Track 0 gaps/overlaps, out-of-range trims, muted primary dialogue, and outputs JSON summaries |

### Build & CLI Usage

```bash
dotnet build native/csharp/TdoCutHost.csproj -c Release
dotnet run --project native/csharp/TdoCutHost.csproj -- --self-test
dotnet run --project native/csharp/TdoCutHost.csproj -- --probe-native
dotnet run --project native/csharp/TdoCutHost.csproj -- --validate path/to/project.json
dotnet run --project native/csharp/TdoCutHost.csproj -- --ffmpeg-dry path/to/project.json ./out
dotnet run --project native/csharp/TdoCutHost.csproj -- --export-edl path/to/project.json 30
dotnet run --project native/csharp/TdoCutHost.csproj -- --export-fcpxml path/to/project.json 30
dotnet run --project native/csharp/TdoCutHost.csproj -- --inspect path/to/project.json
dotnet run --project native/csharp/TdoCutHost.csproj -- --chapters path/to/project.json
dotnet run --project native/csharp/TdoCutHost.csproj -- --diff before.json after.json
dotnet run --project native/csharp/TdoCutHost.csproj -- --balance-captions "Long sentence to split cleanly"
dotnet run --project native/csharp/TdoCutHost.csproj -- --ffprobe media.mp4
```

---

## 3. Python Companion & FFmpeg Tooling (`python_src/`)

Requires Python 3.10+, `ffmpeg`/`ffprobe` on `PATH`, and `pip install -r python_src/requirements.txt`.

### Modules

| File | Purpose |
| --- | --- |
| `ffmpeg_engine.py` | Multi-track FFmpeg command builder (`FFmpegRenderEngine`), color space profiles (`rec709`, `hlg`, `hdr10`), 3-band EQ, speed/atempo, SRT burn-in |
| `studio_cli_bridge.py` | JSON-stdout CLI bridge (`probe`, `scene-cut`, `beat-detect`, `transcribe`, `tts`, `render`) |
| `proxy_generator.py` | Adaptive `540p`/`720p` H.264/HEVC proxy command builder and dry-run batch planner (`-fps_mode cfr`) |
| `waveform_peaks.py` | PCM/WAV decoding (8/16/24-bit) and min/max/RMS peak downsampling |
| `thumbnail_strip.py` | Contact-sheet sprite geometry, WebVTT `#xywh=` cues, and timeline strip FFmpeg commands |
| `edl_fcpxml_exporter.py` | CMX 3600 EDL and FCPXML v1.10 exporter from TDO-CUT project JSON |
| `project_validator.py` | Validates source bounds, Track 0 overlaps, bilingual caption parity, and export readiness |
| `audio_loudness.py` | Loudness analysis and normalization helpers |
| `subtitle_aligner.py` | Caption timing and alignment utilities |
| `ui_main_window.py` / `timeline_widget.py` | PyQt6 desktop workstation UI |

### Running Python Tests

```bash
python -m unittest discover -s python_src -p "test_*.py" -v
```
Covers `test_ffmpeg_engine.py`, `test_native_extras.py`, and `test_studio_tools.py`.
