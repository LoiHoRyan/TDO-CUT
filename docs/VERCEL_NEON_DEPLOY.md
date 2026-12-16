# Vercel, Neon PostgreSQL & Docker Deployment Guide

TDO-CUT supports zero-config cloud hosting on **Vercel + Neon PostgreSQL** as well as self-hosted **Docker Compose** deployments with local FFmpeg rendering.

## 1. Vercel Hobby Serverless Function Limit (`<= 12` Rule)

Vercel Hobby plans enforce a hard limit of **12 serverless functions** per deployment (`MAX_VERCEL_SERVERLESS_FUNCTIONS = 12` in [scripts/verify-deploy.mjs](../scripts/verify-deploy.mjs)).

- Every `.ts`/`.js`/`.mjs`/`.cjs` file under `api/` (excluding `api/_lib/` and test/type files) counts as one serverless function and must be registered in `vercel.json`.
- TDO-CUT currently uses **11 of 12** slots:

| Function Path | `maxDuration` | `memory` | Responsibility |
| --- | --- | --- | --- |
| `api/health.ts` | 10s | 256 MB | Service runtime & endpoint inventory |
| `api/db/status.ts` | 10s | 256 MB | PostgreSQL/Neon connectivity check |
| `api/projects.ts` | 15s | 512 MB | List and upsert projects |
| `api/projects/[id].ts` | 15s | 512 MB | Get/delete project + `?snapshots=1` checkpoints |
| `api/projects/[id]/trash.ts` | 10s | 256 MB | Move project to/from trash |
| `api/projects/[id]/duplicate.ts` | 15s | 512 MB | Duplicate project with regenerated clip IDs |
| `api/settings.ts` | 10s | 256 MB | Read/write `app_settings` key-value JSONB |
| `api/tts.ts` | 25s | 512 MB | Neural voiceover synthesis (`msedge-tts`) |
| `api/ai-proxy.ts` | 30s | 256 MB | Server-side director proxy |
| `api/transcribe.ts` | 30s | 512 MB | Speech-to-text transcription endpoint |
| `api/translate.ts` | 25s | 256 MB | Subtitle line translation endpoint |

Shared helpers live in `api/_lib/http.ts` (the leading `_` prevents Vercel from deploying it as a function).

### `vercel.json` Configuration

- `installCommand`: `npm install --legacy-peer-deps`
- `buildCommand`: `npm run build`
- `outputDirectory`: `dist`
- **SPA Fallback Rewrite**: `/((?!api/).*)` -> `/index.html`
- **Security & PWA Headers**: Sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`, `Permissions-Policy`, immutable caching for `/assets/(.*)`, and `application/manifest+json; charset=utf-8` for `/manifest.webmanifest`.

## 2. Neon PostgreSQL Setup on Vercel

1. In your Vercel project, open **Storage -> Connect Store -> Neon** (or set `POSTGRES_URL` / `DATABASE_URL` in Environment Variables).
2. `src/server/db.ts` automatically enables SSL for `neon.tech` or `sslmode=require`, sizes serverless pools (`max: 3`, `idleTimeoutMillis: 10000`), and executes idempotent schema initialization (`CREATE TABLE IF NOT EXISTS ...`) on first query.
3. Optionally apply `db/schema.sql` and `db/migrations/001_init.sql`, `002_snapshots_indexes.sql`, `003_audit_and_assets.sql` directly via `psql` or run `npm run db:check` locally against the Neon connection string.
4. Optional environment variables:
   - `ALLOWED_ORIGIN`: Restrict CORS origins on Vercel API endpoints.
   - `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENAI_API_KEY`: Optional server-side credentials for `api/transcribe.ts` and `api/translate.ts`.

If no database URL is configured, API DB routes return HTTP `503` (`code: 'DB_NOT_CONFIGURED'`) and the client automatically operates in local IndexedDB mode.

## 3. Docker Compose Self-Hosting (App + PostgreSQL + FFmpeg)

[Dockerfile](../Dockerfile) uses a 4-stage `node:22-bookworm-slim` build (`base`, `deps`, `builder`, `runner`), installs `ffmpeg`, `ca-certificates`, and `curl`, runs as non-root user `tdocut` (`uid/gid 10001`), and exposes port `3000` with a `/api/health` `HEALTHCHECK`.

[docker-compose.yml](../docker-compose.yml) orchestrates two services:

- **`postgres`** (`postgres:16-alpine`, container `tdocut_postgres`):
  - Mounts `./db/schema.sql` to `/docker-entrypoint-initdb.d/01-schema.sql:ro`.
  - Persists database files in volume `tdocut_pgdata`.
  - Healthcheck via `pg_isready`.
- **`tdocut-app`** (container `tdocut_studio`):
  - Waits for `postgres` healthy state.
  - Connects via `DATABASE_URL=postgresql://${POSTGRES_USER:-postgres}:${POSTGRES_PASSWORD:-postgres}@postgres:5432/${POSTGRES_DB:-tdocut_db}`.
  - Persists `/app/projects` in volume `tdocut_projects`.

```bash
cp .env.example .env
docker compose up -d --build
```

Verify health at `http://localhost:3000/api/health` and `http://localhost:3000/api/db/status`.

## 4. Pre-Deploy Verification

Run the deployment guard before pushing or deploying:

```bash
node scripts/verify-deploy.mjs
npm test
npm run build
```

`verify-deploy.mjs` verifies:
- `api/` function count `<= 12` and 1:1 sync with `vercel.json` `functions` entries + SPA rewrite rule.
- Zero leaked API keys or hardcoded desktop paths in `src/` and `api/`.
- Presence and idempotent DDL of `db/schema.sql`, `db/migrations/001_init.sql`, `db/migrations/002_snapshots_indexes.sql`, and `src/db/schema.sql`.
