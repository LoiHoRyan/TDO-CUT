import cppCoreEngineSrc from '../../native/cpp/tdocut_core_engine.cpp?raw';
import csHybridBridgeSrc from '../../native/csharp/HybridUiBridge.cs?raw';
import csProgramSrc from '../../native/csharp/Program.cs?raw';
import ffmpegEngineSrc from '../../python_src/ffmpeg_engine.py?raw';
import testFfmpegEngineSrc from '../../python_src/test_ffmpeg_engine.py?raw';
import uiMainWindowSrc from '../../python_src/ui_main_window.py?raw';
import timelineWidgetSrc from '../../python_src/timeline_widget.py?raw';

export interface PythonSourceModule {
  id: string;
  filename: string;
  role: string;
  linesCount: string;
  description: string;
  code: string;
}

const lineLabel = (src: string) => `${src.split(/\r?\n/).length} lines`;

export const ARCHITECTURE_DIAGRAM = `TDO_CUT_Studio/ (Kiến trúc Lai Đa Ngôn Ngữ — Web SPA + Native Companion)
├── native/cpp/                         # [TẦNG 1: C++20 CORE ENGINE — Shared Library ABI]
│   ├── tdocut_core_engine.hpp          # Header C ABI đầy đủ (structs + 24 exported extern "C" kernels)
│   ├── tdocut_core_engine.cpp          # Histogram Scene-Cut, Chroma Key, Color Grade, Box Blur/Sharpen, Full .cube 3D LUT, Stereo Biquad EQ
│   ├── tdocut_cpp_selftest.cpp         # Bộ kiểm thử C++20 native assertions (LUT trilinear, Stereo EQ, Blur/Sharpen, Color Grade)
│   └── CMakeLists.txt                  # Build chuẩn CMake C++20 Shared Library (.dll / .so / .dylib) + CTest
│
├── native/csharp/                      # [TẦNG 2: C# .NET P/INVOKE BRIDGE & BATCH VALIDATOR]
│   ├── TdoCutHost.csproj               # .NET Console/Host Bridge không phụ thuộc ngoài
│   ├── HybridUiBridge.cs               # Interop ABI khớp 1:1 với C++, Project JSON Validator, FCPXML & FFmpeg Args
│   └── Program.cs                      # CLI --validate / --ffmpeg-dry / --export-fcpxml / --inspect / --probe-native
│
├── src/                                # [WEB NATIVE UI — Vite + React + TypeScript + WebCodecs]
│   ├── App.tsx                         # Workspace 4 vùng, Undo/Redo History, Color Wheels & Curves
│   ├── components/MultiTrackTimeline.tsx
│   ├── components/VideoPreviewCanvas.tsx
│   └── components/ExportVideoModal.tsx # WebCodecs Offline Export + mp4-muxer + OfflineAudioContext
│
└── python_src/                         # [TẦNG 3: PYTHON PYQT6 & FFMPEG AUTOMATION SUITE]
    ├── ffmpeg_engine.py                # Multi-track video/audio amix, setpts, atempo chain, EQ, SRT subtitle burn-in
    ├── studio_cli_bridge.py            # Headless JSON CLI (probe, scene-cut, beat-detect, transcribe, tts, render)
    ├── ui_main_window.py               # PyQt6 QMediaPlayer Workstation + Real AsyncTaskWorker
    ├── timeline_widget.py              # QGraphicsView Multi-track Timeline + Edge Trim Handles
    └── requirements.txt`;

export const PYTHON_MODULES: PythonSourceModule[] = [
  {
    id: 'ui_main_window',
    filename: 'ui_main_window.py',
    role: 'Giao diện 4 vùng PyQt6 + QMediaPlayer',
    linesCount: lineLabel(uiMainWindowSrc),
    description:
      'Tích hợp QMediaPlayer đồng bộ thời gian thực, AsyncTaskWorker gọi FFmpegRenderEngine / PySceneDetect / Faster-Whisper / yt-dlp, và xuất CapCut PC Draft JSON chuẩn source_timerange.',
    code: uiMainWindowSrc,
  },
  {
    id: 'timeline_widget',
    filename: 'timeline_widget.py',
    role: 'QGraphicsView Multi-Track Timeline & Trim Handles',
    linesCount: lineLabel(timelineWidgetSrc),
    description:
      'Timeline đa tầng viết trên QGraphicsView với con trỏ cắt mép trái/phải trực tiếp trên ClipItem, ghim Tack trên thước đo, nhãn Motif/Diff, Shuffle đảo cảnh và Ripple Pack Track 0.',
    code: timelineWidgetSrc,
  },
  {
    id: 'ffmpeg_engine',
    filename: 'ffmpeg_engine.py',
    role: 'Backend FFmpeg Render & Multi-Track Audio Mix',
    linesCount: lineLabel(ffmpegEngineSrc),
    description:
      'Engine dựng lệnh FFmpeg thực tế: giữ đúng tỷ lệ (16:9/9:16/1:1/4:3/3:4), CFR -vsync cfr, trộn âm thanh -14 LUFS, Motif metrics, FFprobe verify, Timeline Diff và đốt phụ đề SRT UTF-8.',
    code: ffmpegEngineSrc,
  },
  {
    id: 'cpp_core_engine',
    filename: 'tdocut_core_engine.cpp',
    role: 'Tầng 1: C++20 Core Engine (ABI extern "C")',
    linesCount: lineLabel(cppCoreEngineSrc),
    description:
      'Thư viện chia sẻ C++20 triển khai Histogram Scene-Cut, Chroma Key RGBA, Color Grade RGBA, Separable Box Blur & Unsharp Sharpen, Full .cube 3D LUT trilinear interpolation, Stereo/Multichannel 3-Band Biquad EQ, Grain/Feather và RMS Audio dBFS.',
    code: cppCoreEngineSrc,
  },
  {
    id: 'cs_hybrid_bridge',
    filename: 'HybridUiBridge.cs',
    role: 'Tầng 2: C# .NET P/Invoke & Project Validator',
    linesCount: lineLabel(csHybridBridgeSrc),
    description:
      'Cầu nối .NET DllImport khớp cấu trúc ABI C++, kiểm tra tính hợp lệ của project JSON và sinh tham số FFmpeg batch render.',
    code: csHybridBridgeSrc,
  },
  {
    id: 'cs_program',
    filename: 'Program.cs',
    role: 'Tầng 2: C# .NET CLI Host & Self-Test',
    linesCount: lineLabel(csProgramSrc),
    description:
      'Ứng dụng CLI .NET hỗ trợ --validate, --ffmpeg-dry, --export-edl, --chapters, --diff, --balance-captions, --ffprobe, --probe-native và --self-test.',
    code: csProgramSrc,
  },
  {
    id: 'test_ffmpeg_engine',
    filename: 'test_ffmpeg_engine.py',
    role: 'Tầng 3: Python Unit Test Suite',
    linesCount: lineLabel(testFfmpegEngineSrc),
    description:
      'Bộ test unittest kiểm thử FFmpeg filtergraph builder, setpts/atempo trim, tỷ lệ khung hình, EQ và YouTube chapters.',
    code: testFfmpegEngineSrc,
  },
];
