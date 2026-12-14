# TDO CUT — Multimedia Video Editing Software

A multi-layered web and desktop video editing studio featuring a 4-zone Desktop layout, CapCut-style Mobile Workstation, 9 Resource Tabs, Keyframes, Speed Curves, HSL grading, and a Multi-Track Timeline.

## Key Features

- **Multi-Track Timeline**: Supports multi-layer editing (Video, Audio, Text, Stickers, Effects, Adjustments) with drag-and-drop, magnetic snapping, edge auto-scroll, and ripple trimming.
- **Browser WebCodecs + Offline Audio Engine**: Renders frame-by-frame MP4 (`VideoEncoder` + `AudioEncoder` AAC/Opus + `mp4-muxer`) and offline mixed 48kHz stereo audio directly in the browser on Vercel without requiring server-side FFmpeg.
- **AI Studio Toolkit**: Browser-side Whisper speech-to-subtitle (`@huggingface/transformers`), serverless `/api/tts` neural voiceover synthesis, MediaPipe background removal, and frame histogram scene-cut detection.
- **Local Full-Stack & Native Companion**: Optional local Express + PostgreSQL + FFmpeg server (`server.ts`) and standalone native desktop source references (`python_src/` & `native/`).

## Deployment Modes

### Vercel (Static SPA + Serverless TTS)
- Deploys `dist/` built via `npm run build` with `api/tts.ts` as the serverless TTS function.
- Project state and imported media blobs persist locally via IndexedDB.

### Local Development
```bash
npm install --legacy-peer-deps
npm run lint
npm test
npm run dev
```

<img width="1254" height="1254" alt="logo" src="https://github.com/user-attachments/assets/5aed6702-6218-402e-8bd9-b22f4cc6c730" />
