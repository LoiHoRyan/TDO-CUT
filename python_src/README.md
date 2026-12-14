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

## Headless FFmpeg Render Engine Check

```bash
python -c "from ffmpeg_engine import FFmpegRenderEngine; print('FFmpeg ready:', FFmpegRenderEngine().is_ffmpeg_available())"
```
