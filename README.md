<img width="88" height="88" align="left" alt="TDOCUT Logo" src="https://github.com/user-attachments/assets/5aed6702-6218-402e-8bd9-b22f4cc6c730" />

# TDO-CUT — Multi-Track Web & Desktop Video Editing Studio

TDO-CUT is a multi-layered video editing studio featuring a 4-zone Desktop Workstation, a touch-friendly Mobile Workstation, 9 resource tabs, keyframe animation, speed curves, 3D LUT and selective HSL grading, offline WebCodecs rendering, and optional native desktop companions.

<br clear="left"/>

## Key Features

- **Multi-Track Timeline**: Video, Audio, Text/Subtitle, Overlay/PIP, and custom layers with track lock/solo/mute/hide, razor blade splitting (`B` / `Ctrl+B`), `Ctrl+C`/`Ctrl+X`/`Ctrl+V`, `Alt+Left/Right` frame nudging, magnetic snapping (`N` / `P`), gap compaction, and ripple trimming (`Q` / `W`).
- **Studio Preview & Color Grading**: Platform-aware 9:16 & 16:9 safe-zone HUD, Rule-of-Thirds 3×3 grid, Before/After split comparison, selective HSL grading, 3-way Lift/Gamma/Gain color wheels, `.cube` 3D LUT looks, Film Grain, optical stabilize crop, chroma key with green spill suppression, and rounded PIP overlay borders.
- **Browser WebCodecs + Offline Audio Engine**: Frame-by-frame MP4/WebM encoding (`VideoEncoder` + `AudioEncoder` + `mp4-muxer`), 48 kHz stereo offline mixdown, 3-band RBJ Biquad EQ, dialogue auto-ducking envelopes, `-14/-16/-23` LUFS normalization, equal-power crossfades, animated GIF export, and `.srt`/`.vtt`/`.ass`/`.sbv`/`.edl`/`.xml`/YouTube Chapters exports directly in the browser.
- **Captions, Voiceover & PWA Support**: Browser-side Whisper captions (`@huggingface/transformers`), serverless `/api/tts` neural voiceover (`msedge-tts`), `/api/transcribe`, `/api/translate`, `/api/health` diagnostics, MediaPipe background cutout, PWA `manifest.webmanifest`, and IndexedDB offline persistence.
- **Local Full-Stack & Native Companions**: Local Express + PostgreSQL + FFmpeg server (`server.ts`), Model Context Protocol server (`mcp/tdocut_mcp_server.ts`), C++20 core engine (`native/cpp/`), .NET 11 host bridge (`native/csharp/`), and Python FFmpeg/PyQt6 tooling (`python_src/`).

## Deployment Modes

### 1. Vercel + Neon PostgreSQL (Cloud Serverless)
- Builds `dist/` (`npm run build`) with PWA assets and 11 Node serverless endpoints under `api/` (within the Vercel Hobby 12-function limit).
- Linking a **Neon** PostgreSQL database in Vercel Storage sets `POSTGRES_URL` / `DATABASE_URL` so projects, settings, tacks, and revision snapshots persist across devices, with automatic IndexedDB fallback when no database is configured.
- See [docs/VERCEL_NEON_DEPLOY.md](docs/VERCEL_NEON_DEPLOY.md) and [db/README.md](db/README.md).

### 2. Docker Compose (Self-Hosted App + PostgreSQL + FFmpeg)
```bash
cp .env.example .env
docker compose up -d --build
```
Starts `postgres:16-alpine` with persistent volume `tdocut_pgdata`, initializes `./db/schema.sql`, and serves TDO-CUT with FFmpeg on `http://localhost:3000`.

### 3. Local Development
```bash
npm install --legacy-peer-deps
npm run lint
npm test
npm run db:check
npm run dev
```

## Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start Express + Vite dev server (`tsx server.ts`) |
| `npm run build` | Build production frontend bundle into `dist/` (`vite build`) |
| `npm start` | Start production server (`node server.ts`) |
| `npm run lint` | Type-check TypeScript (`tsc --noEmit`) |
| `npm test` | Run unit & contract test suites (`tsx --test ...`) |
| `npm run db:check` | Verify PostgreSQL/Neon connection & schema (`scripts/verify_postgres.mjs`) |
| `npm run mcp` | Launch stdio MCP timeline server (`tsx mcp/tdocut_mcp_server.ts`) |
| `node scripts/verify-deploy.mjs` | Run Vercel function count, secret/path, and DB schema guards |

## Documentation

- [Architecture Overview](docs/ARCHITECTURE.md)
- [Vercel & Neon Deployment Guide](docs/VERCEL_NEON_DEPLOY.md)
- [Database Schema & Migrations](db/README.md)
- [Export Pipeline & Presets](docs/EXPORT_PIPELINE.md)
- [Audio Mastering & Color Grading](docs/AUDIO_AND_COLOR.md)
- [Keyboard Shortcuts](docs/KEYBOARD_SHORTCUTS.md)
- [MCP Timeline Server](docs/MCP_PROTOCOL.md)
- [Native Engines (C++20, C# .NET, Python)](docs/NATIVE_ENGINES.md) | [native/README.md](native/README.md) | [python_src/README.md](python_src/README.md)
