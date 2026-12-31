<img width="88" height="88" align="left" alt="TDOCUT Logo" src="https://github.com/user-attachments/assets/5aed6702-6218-402e-8bd9-b22f4cc6c730" />

# TDOCUT — Multi-Track Web & Windows Desktop Video Studio

**TDOCUT** is a cross-platform, multi-layered video editing studio featuring a 4-zone Desktop Workstation, a touch-friendly Mobile Workstation, native WebView2 Windows Desktop shell with frameless UI, 3D VFX & keyframe animation, selective HSL grading, WebCodecs hardware-accelerated rendering, and native C++20 / C# .NET / Python FFmpeg companions.

<br clear="left"/>

## Key Capabilities

- **Multi-Track Timeline**: Video, Audio, Text/Subtitle, Overlay/PIP, and 3D VFX layers with track lock/solo/mute/hide, razor blade splitting (`B` / `Ctrl+B`), `Ctrl+C`/`Ctrl+X`/`Ctrl+V`, `Alt+Left/Right` frame nudging, magnetic snapping (`N` / `P`), gap compaction, and ripple trimming (`Q` / `W`).
- **Studio Preview, WebGL2 Shaders & Color Grading**: 54 GPU WebGL2 visual effects (256 total effects), 621 GPU transitions with live **Softness** and **Direction** controls, 82 color filters & `.cube` 3D LUTs, platform-aware 9:16 & 16:9 safe-zone HUD, Rule-of-Thirds 3×3 grid, Before/After split comparison, selective HSL grading, 3-way Lift/Gamma/Gain color wheels, Film Grain, optical stabilize crop, chroma key with green spill suppression, per-letter text animations & karaoke captions, and Three.js 3D VFX layers.
- **Browser WebCodecs & Disk-Streaming Export**: Frame-by-frame MP4/WebM encoding (`VideoEncoder` + `AudioEncoder` + `mp4-muxer` with `FileSystemWritableFileStreamTarget` direct-to-disk streaming), 48 kHz stereo offline mixdown, 3-band RBJ Biquad EQ, dialogue auto-ducking, `-14/-16/-23` LUFS normalization, equal-power crossfades, animated GIF export, and `.srt`/`.vtt`/`.ass`/`.sbv`/`.edl`/`.xml`/YouTube Chapters exports.
- **AI Captions, Voiceover & Editing Assistant**: Browser-side Whisper captions (`@huggingface/transformers`), serverless `/api/tts` neural voiceover (`msedge-tts`), `/api/transcribe`, `/api/translate`, `/api/ai-proxy`, MediaPipe background cutout, and TDOCUT AI timeline automation.
- **Native Windows Desktop & Full-Stack Companions**: Frameless C# .NET 11 + WebView2 desktop host (`native/csharp/`) with instant native Splash Screen, SHA-256 verified **Auto-Updater**, custom `tdocut://` deep-link Google OAuth flow, C++20 core engine (`native/cpp/`), standalone Python FFmpeg tools (`python_src/`), Express + PostgreSQL server (`server.ts`), and MCP server (`mcp/tdocut_mcp_server.ts`).

## Persistent Windows Storage Architecture

TDOCUT separates application binaries (`%LocalAppData%\Programs\TDOCUT`) from user data so software upgrades never overwrite your work:

- **WebView2 Profile, Session, Engine Runtime & Preferences**: `%LocalAppData%\TDOCUT\UserData\` (`engine/` stores downloaded FFmpeg/Python tools across upgrades)
- **Local Projects & Default Video Exports**: `%UserProfile%\Videos\TDOCUT\`
- **Custom Protocol Handler**: `tdocut://auth?token=...` (browser Google OAuth -> Desktop handoff)

## Deployment & Packaging Modes

### 1. Standalone Windows Installer (`release/TDOCUT_Setup.exe`)
Builds Vite frontend (`dist/`), C++20 shared engine (`tdocut_core_engine.dll`), self-contained `.NET 11` WPF/WebView2 host (`TdoCutHost.exe`), bundled Node server (`server.mjs`), `EULA.txt`, and `THIRD_PARTY_LICENSES.txt` into a lightweight bilingual (English / Vietnamese) Inno Setup 6 installer (~89.6 MB) plus a SHA-256 verified companion engine pack (`TDOCUT-Engine-Pack-win-x64.zip`) downloaded automatically during setup (or use `-FullOffline` to bundle everything into one offline `.exe`):
```powershell
powershell -ExecutionPolicy Bypass -File scripts/build-windows-installer.ps1 -RequireInstallerCompiler
```

### 2. Vercel + Neon PostgreSQL (Cloud Serverless)
- Builds `dist/` (`npm run build`) with PWA assets and 12 Node serverless endpoints under `api/` (including Better Auth Email OTP + Google OAuth, `/api/projects/*`, `/api/ai-proxy`, `/api/tts`, `/api/transcribe`, `/api/translate`).
- Linking a **Neon** PostgreSQL database in Vercel Storage sets `POSTGRES_URL` / `DATABASE_URL` so user accounts, projects, settings, and revision snapshots sync across Web and Desktop.
- See [docs/VERCEL_NEON_DEPLOY.md](docs/VERCEL_NEON_DEPLOY.md) and [db/README.md](db/README.md).

### 3. Docker Compose (Self-Hosted App + PostgreSQL + FFmpeg)
```bash
cp .env.example .env
docker compose up -d --build
```
Starts `postgres:16-alpine` with persistent volume `tdocut_pgdata`, initializes `./db/schema.sql`, and serves TDOCUT with FFmpeg on `http://localhost:3000`.

### 4. Local Development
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
| `npm start` | Start production server (`tsx server.ts`) |
| `npm run lint` | Type-check TypeScript (`tsc --noEmit`) |
| `npm test` | Run unit & contract test suites (`tsx --test ...`) |
| `npm run db:check` | Verify PostgreSQL/Neon connection & schema (`scripts/verify_postgres.mjs`) |
| `npm run mcp` | Launch stdio MCP timeline server (`tsx mcp/tdocut_mcp_server.ts`) |
| `node scripts/verify-deploy.mjs` | Run Vercel function count, secret/path, and DB schema guards |

## License & Documentation

TDOCUT Studio is open-source software licensed under the **[MIT License](LICENSE)**.

- [MIT License](LICENSE) | [End User License Notice (EULA)](EULA.txt) | [Third-Party Software Licenses](THIRD_PARTY_LICENSES.txt)
- [Architecture Overview](docs/ARCHITECTURE.md)
- [Vercel & Neon Deployment Guide](docs/VERCEL_NEON_DEPLOY.md)
- [Database Schema & Migrations](db/README.md)
- [Export Pipeline & Presets](docs/EXPORT_PIPELINE.md)
- [Audio Mastering & Color Grading](docs/AUDIO_AND_COLOR.md)
- [Keyboard Shortcuts](docs/KEYBOARD_SHORTCUTS.md)
- [MCP Timeline Server](docs/MCP_PROTOCOL.md)
- [Native Engines (C++20, C# .NET, Python)](docs/NATIVE_ENGINES.md) | [native/README.md](native/README.md) | [python_src/README.md](python_src/README.md)
