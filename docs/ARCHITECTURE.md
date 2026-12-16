# TDO-CUT Architecture Overview

TDO-CUT is structured as a hybrid web-first NLE with zero-dependency TypeScript core engines, dual deployment backends (Vercel Serverless or local/Docker Express + FFmpeg), an MCP timeline automation server, and optional native desktop engines.

## System Topology

```
+-------------------------------------------------------------------+
|                      React 19 + Vite 8 SPA                        |
|  src/App.tsx  |  MobileWorkstation  |  MultiTrackTimeline         |
|  VideoPreviewCanvas | ExportVideoModal | HomeLauncherAndModals    |
+-------------------------------+-----------------------------------+
                                |
+-------------------------------v-----------------------------------+
|                Pure TypeScript Core Engines (src/utils/)          |
|  timelineEngine | canvasEffects | audioMastering | lutPresets     |
|  chromaKeyMath  | colorScopes   | exportPresets  | shortcutRegistry|
|  exportDiagnostics | subtitleExporter | projectDatabase | timelineDiff|
+---------------+-------------------------------+-------------------+
                |                               |
   +------------v------------+     +------------v------------+
   | Vercel Serverless (api/)|     | Local / Docker Server   |
   | 11 functions (<=12 max) |     | server.ts (Express 4)   |
   | + Neon PostgreSQL       |     | + FFmpeg/ffprobe export |
   | + IndexedDB fallback    |     | + PostgreSQL 16         |
   +-------------------------+     +-------------------------+
                                                |
   +--------------------------------------------v--------------------+
   |              Automation & Native Desktop Companions             |
   |  mcp/tdocut_mcp_server.ts   | native/cpp/ (C++20 shared lib)    |
   |  native/csharp/ (.NET 11)   | python_src/ (PyQt6 + FFmpeg CLI)  |
   +-----------------------------------------------------------------+
```

## Directory Responsibilities

| Path | Role |
| --- | --- |
| `src/App.tsx` | Main 4-zone Desktop Workstation shell, project state, undo/redo history, keyboard dispatch, and view switching |
| `src/components/` | UI components: `MultiTrackTimeline.tsx`, `VideoPreviewCanvas.tsx`, `ExportVideoModal.tsx`, `HomeLauncherAndModals.tsx`, `MobileWorkstation.tsx`, `AiDirectorPanel.tsx`, `PythonCodeExplorer.tsx`, `NyPreviewThumb.tsx` |
| `src/utils/` | Pure, testable TypeScript engines with zero DOM/Node-FS coupling where DSP/math is shared across UI, workers, and MCP |
| `src/server/db.ts` | PostgreSQL/Neon connection pooling, schema auto-init, and CRUD for `projects`, `app_settings`, and `project_snapshots` |
| `api/` | 11 Vercel Node serverless endpoints + `api/_lib/http.ts` shared CORS/JSON/error helpers |
| `server.ts` | Express server combining `/api/*` routes, Vite middleware (dev) / `dist/` static hosting (prod), and `/api/export-video` FFmpeg job runner |
| `db/` | Canonical `schema.sql` and idempotent SQL migrations (`001_init.sql`, `002_snapshots_indexes.sql`, `003_audit_and_assets.sql`) |
| `mcp/` | JSON-RPC 2.0 stdio MCP server (`tdocut_mcp_server.ts`) exposing timeline inspection, editing, audit, and export tools |
| `native/cpp/` | C++20 DSP/NLE shared library (`tdocut_core_engine`) and header-only math modules |
| `native/csharp/` | .NET 11 host bridge (`TdoCutHost`) with P/Invoke interop, batch FFmpeg planner, EDL/FCPXML, and timeline auditing |
| `python_src/` | Python FFmpeg render engine, headless CLI bridge, proxy/waveform/thumbnail tools, and PyQt6 desktop workstation |
| `scripts/` | `verify-deploy.mjs` (Vercel/secret/path/DB checks) and `verify_postgres.mjs` (`npm run db:check`) |

## Default Timeline Track Model

Defined in `DEFAULT_TIMELINE_TRACKS` ([src/utils/timelineEngine.ts](../src/utils/timelineEngine.ts)):

| `trackIndex` | Name | Type | Purpose |
| --- | --- | --- | --- |
| `0` | Video chính | `video` | Magnetic primary video spine |
| `1` | Âm thanh | `audio` | Music, SFX, and voiceover audio tracks |
| `2` | Văn bản / Phụ đề | `text` | Subtitles, bilingual captions, and title cards |
| `3` | Lớp phủ / PIP | `overlay` | Picture-in-picture overlays, stickers, and secondary visual layers |
| `4+` | Custom Layers | `effect` / `overlay` | Additional user or Motif/FX layers |

## Persistence & Offline Sync

1. On startup or project save, the frontend probes `/api/db/status` and `/api/projects`.
2. When PostgreSQL/Neon is configured (`POSTGRES_URL` or `DATABASE_URL`), projects and checkpoints persist in PostgreSQL with monotonic `version` increments.
3. When running statically or without a database (`503 DB_NOT_CONFIGURED`), `src/utils/projectDatabase.ts` transparently stores projects and media blobs in browser IndexedDB.
