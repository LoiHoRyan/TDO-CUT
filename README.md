# TDO CUT — Multimedia Video Editing Software

A multi-layered web and desktop video editing studio featuring a 4-zone Desktop layout, CapCut-style Mobile Workstation, 9 Resource Tabs, Keyframes, Speed Curves, HSL grading, and a Multi-Track Timeline.

## Key Features

- **Multi-Track Timeline**: Supports multi-layer editing (Video, Audio, Text, Stickers, Effects, Adjustments) with track lock/solo, razor blade laser guide (`B`), `Ctrl+D` clip duplicate, `Alt+Left/Right` frame nudging, Zoom-to-Fit (`Shift+Z`), magnetic snapping, gap compaction, and ripple trimming.
- **Studio Preview & Color Grading**: Platform-aware 9:16 TikTok/Reels & 16:9 Broadcast Safe-Zone HUD, Rule-of-Thirds 3×3 grid, interactive Before/After split color comparison, 8-channel Selective HSL, Luma Curves, 3-way Lift/Gamma/Gain Color Wheels, `.cube` 3D LUT looks, Film Grain, Highlight Halation, optical stabilize crop, and rounded PIP overlay borders.
- **Browser WebCodecs + Offline Audio Engine**: Renders frame-by-frame MP4 (`VideoEncoder` + `AudioEncoder` AAC/Opus + `mp4-muxer`) with 48kHz stereo offline mixdown, 3-band RBJ Biquad EQ, Auto-Ducking envelopes, `-14/-16/-23` LUFS normalization, equal-power crossfades, configurable GIF export, and `.srt`/`.vtt`/`.edl`/`.xml`/YouTube Chapters exports directly in browser on Vercel.
- **AI Studio Toolkit & PWA Support**: Browser-side Whisper captions (`@huggingface/transformers`), batch caption search-and-replace/wrapping/punctuation cleanup, serverless `/api/tts` neural voiceover + `/api/health` diagnostics, MediaPipe background cutout with Hermite edge feathering, PWA `manifest.webmanifest`, and IndexedDB quota pruning.
- **Local Full-Stack & Native Companion**: Optional local Express + PostgreSQL + FFmpeg server (`server.ts`) and standalone desktop modules (`native/` C++20 & .NET C#, `python_src/` PyQt6 & FFmpeg).

## Deployment Modes

### Vercel + Neon PostgreSQL (Cloud Serverless)
- Deploys `dist/` (`npm run build`) with PWA support and serverless Node endpoints in `api/` (`/api/projects`, `/api/db/status`, `/api/settings`, `/api/tts`, `/api/health`).
- Connect a **Neon** PostgreSQL database in Vercel Storage (automatically sets `POSTGRES_URL` / `DATABASE_URL`) so projects, settings, AI Tacks, and revision snapshots persist across devices without data loss, with automatic IndexedDB offline sync.

### Docker Compose (Self-Hosted App + PostgreSQL + FFmpeg)
```bash
cp .env.example .env
docker compose up -d --build
```
Starts PostgreSQL 16 with persistent volume `tdocut_pgdata`, initializes `src/db/schema.sql`, and launches TDO-CUT on `http://localhost:3000`.

### Local Development
```bash
npm install --legacy-peer-deps
npm run lint
npm test
npm run dev
```

<img width="1254" height="1254" alt="logo" src="https://github.com/user-attachments/assets/5aed6702-6218-402e-8bd9-b22f4cc6c730" />
