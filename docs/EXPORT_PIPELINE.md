# TDO-CUT Export Pipeline & Presets

TDO-CUT supports client-side browser rendering (for Vercel/static deployments) and full FFmpeg transcoding (when running `server.ts` locally or in Docker), plus NLE/caption interchange formats.

## 1. Dual Video Export Paths

### Path A: Browser WebCodecs + Offline Audio (`src/components/ExportVideoModal.tsx`)

Runs entirely in the browser with zero server dependency:
- **Capabilities Check**: `probeBrowserExportCapabilities()` in [src/utils/exportDiagnostics.ts](../src/utils/exportDiagnostics.ts) checks `VideoEncoder`, `AudioEncoder`, `VideoFrame`, `AudioData`, `MediaRecorder`, `OfflineAudioContext`, and WebGPU availability.
- **Video + Audio Muxing**: Encodes frame-by-frame via WebCodecs (`mp4-muxer` and `mp4box`) with offline 48 kHz stereo audio mixdown, transition clipping, chroma key, selective color grading, beauty retouch, film grain, and Motif overlays.
- **Animated GIF**: Pure client encoder in [src/utils/gifEncoder.ts](../src/utils/gifEncoder.ts) (`encodeRgbaFramesToGifBlob`).
- **Audio-Only Export**: `resolveAudioOnlyExportSpec()` supports `'wav' | 'aac' | 'opus' | 'mp3'` strategies.
- **Color Space Metadata**: `resolveColorSpaceExportMetadata()` configures `'Rec.709 SDR'`, `'HLG HDR'`, or `'PQ HDR10'` metadata.

### Path B: Local / Docker FFmpeg Server (`server.ts`)

When connected to the Express backend with `ffmpeg` and `ffprobe` installed:
- `POST /api/export-video`: Accepts `application/octet-stream` payload (`ExportRequestPayload`, up to `1500mb`) and spawns a background FFmpeg render job supporting `mp4`, `mov`, `webm`, `gif` and codecs `h264`, `hevc`, `av1`, `prores4444`.
- `GET /api/export-video/status/:jobId`: Reports `status`, `progressPct`, `encodedSec`, `totalSec`, `fileSize`, `resolution`, `bitrateMbps`, and `mimeType`.
- `POST /api/export-video/cancel/:jobId`: Terminates the active FFmpeg process and cleans up temp files.
- `GET /api/export-video/chunk/:jobId`: Streams the finished export in chunks up to `16 MB` per request (`offset`, `length`) and cleans up temp files after the final chunk.

## 2. Platform Export Presets (`src/utils/exportPresets.ts`)

`EXPORT_PLATFORM_PRESETS` defines five validated delivery targets resolved via `resolvePlatformExportConfig(presetOrId, overrides)`:

| Preset ID | Aspect | Resolution | FPS | Container | Codec | Video Target / Max | Audio | Limits |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `tiktok-1080p-60` | `9:16` | `1080×1920` | 60 | `mp4` | `h264` | 14,000 / 20,000 kbps | AAC 192 kbps @ 48 kHz | 600s, 287.6 MB |
| `youtube-4k` | `16:9` | `3840×2160` | 60 | `mp4` | `hevc` | 42,000 / 68,000 kbps | AAC 320 kbps @ 48 kHz | — |
| `shorts-9-16` | `9:16` | `1080×1920` | 60 | `mp4` | `h264` | 15,000 / 24,000 kbps | AAC 192 kbps @ 48 kHz | 180s |
| `instagram-4-5` | `4:5` | `1080×1350` | 30 | `mp4` | `h264` | 8,500 / 14,000 kbps | AAC 160 kbps @ 48 kHz | 90s, 650 MB |
| `web-compact` | `16:9` | `1280×720` | 30 | `webm` | `vp9` | 3,200 / 5,000 kbps | Opus 128 kbps @ 48 kHz | — |

Helper functions:
- `getExportPlatformPreset(idOrName)`: Lookup by ID or display name.
- `calculateGopFrames(fps, gopSeconds)`: Computes keyframe interval in frames.
- `calculateEstimatedExportSizeMb(durationSec, videoBitrateKbps, audioBitrateKbps)`: Estimates decimal MB output size (`1 MB = 8,000 kilobits`).
- `resolvePlatformExportConfig()`: Applies optional overrides (`fps`, `codec`, `qualityScale`, `gopSeconds`, `durationSec`, `audioBitrateKbps`, `audioSampleRateHz`, `muteAudio`) and emits platform duration/size warnings.

## 3. Captions & NLE Interchange Exports

- **Subtitles ([src/utils/subtitleExporter.ts](../src/utils/subtitleExporter.ts))**:
  - `extractBilingualSubtitleCues()` supports `'stacked' | 'primary-only' | 'translation-only'` modes.
  - Serializers: `serializeSubtitlesToSrt`, `serializeSubtitlesToVtt`, `serializeBilingualAss`, `serializeSubtitlesToSbv`, and plain transcripts.
- **NLE & Chapters ([src/utils/timelineEngine.ts](../src/utils/timelineEngine.ts))**:
  - `exportTimelineToEdl`: CMX 3600 `.edl`
  - `exportTimelineToXml`: XML timeline export
  - `exportMarkersToYouTubeChapters`: `00:00` anchored YouTube Chapters
- **Native / Python Companion Exporters**:
  - [python_src/edl_fcpxml_exporter.py](../python_src/edl_fcpxml_exporter.py): `export_cmx3600_edl` & `export_fcpxml_v1_10`
  - [native/csharp/HybridUiBridge.cs](../native/csharp/HybridUiBridge.cs) & [RenderPresetCatalog.cs](../native/csharp/RenderPresetCatalog.cs)
