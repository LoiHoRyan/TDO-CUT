# TDO CUT Python Desktop Companion

Standalone PyQt6 + FFmpeg desktop studio modules paired with the TDO CUT Web Studio.
Notice that the hosted Vercel deployment runs purely as a Vite static SPA + `/api/tts` serverless function; these Python modules are strictly for local workstation batch rendering, PySceneDetect cuts, Faster-Whisper captions, and CapCut PC Draft export.

## Setup

```bash
pip install -r requirements.txt
```

Requires `ffmpeg` and `ffprobe` on system `PATH`.

## Run Workstation

```bash
python ui_main_window.py
```

## Headless FFmpeg Render Engine & Tests

Includes 3-band `equalizer=` DSP mapping, stabilize crop zoom, CFR `-vsync cfr` encoding, `-14 LUFS` `loudnorm` helpers, SFX peak alignment, Motif frame math, clause balancing, Timeline Diff, CMX 3600 EDL export (`export_timeline_to_edl`), and YouTube Chapters export (`export_youtube_chapters`).

```bash
python -m unittest discover -s python_src -v
python -c "from python_src.ffmpeg_engine import FFmpegRenderEngine; print('FFmpeg ready:', FFmpegRenderEngine().is_ffmpeg_available())"
```
