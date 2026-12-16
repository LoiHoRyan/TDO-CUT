# TDO-CUT PostgreSQL & Neon Database Guide

TDO-CUT uses PostgreSQL (Neon Serverless on Vercel or PostgreSQL 16 in Docker/local) via `pg` in [src/server/db.ts](../src/server/db.ts) and automatically falls back to browser IndexedDB ([src/utils/projectDatabase.ts](../src/utils/projectDatabase.ts)) when no database is configured.

## Connection Resolution Order

`resolveDatabaseConnectionInfo()` checks environment variables in this order:

1. `POSTGRES_URL`
2. `DATABASE_URL`
3. `POSTGRES_PRISMA_URL`
4. `POSTGRES_URL_NON_POOLING`
5. `NEON_DATABASE_URL`
6. `PG_CONNECTION_STRING`
7. Individual variables: `PGHOST` + `PGUSER` + `PGDATABASE` (with optional `PGPASSWORD`, `PGPORT`)

### SSL & Pool Sizing

- **SSL**: Enabled (`{ rejectUnauthorized: false }`) when `PGSSL=true`, `sslmode=require` / `sslmode=verify-full` is present, or the host matches `neon.tech`, `supabase.com`, or `rds.amazonaws.com`.
- **Pool Limits**:
  - Serverless (`VERCEL` or `AWS_LAMBDA_FUNCTION_NAME`): `max: 3`, `idleTimeoutMillis: 10000`, `connectionTimeoutMillis: 6000`.
  - Local / Docker Express: `max: 10`, `idleTimeoutMillis: 30000`, `connectionTimeoutMillis: 6000`.
- **Fallback Behavior**: If unconfigured, `ensureDbReady()` throws `DbNotConfiguredError` (`code: 'DB_NOT_CONFIGURED'`), causing API routes to return HTTP `503` with `engine: 'fallback'` so the frontend seamlessly uses local IndexedDB.

## Schema & Migrations

All DDL files are idempotent (`CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`):

| File | Purpose |
| --- | --- |
| [db/schema.sql](schema.sql) | Canonical consolidated DDL mounted into Docker Postgres (`/docker-entrypoint-initdb.d/01-schema.sql`) |
| [src/db/schema.sql](../src/db/schema.sql) | Runtime copy read by `scripts/verify_postgres.mjs` (`npm run db:check`) |
| [db/migrations/001_init.sql](migrations/001_init.sql) | Base tables: `projects`, `app_settings`, `project_snapshots` and initial B-tree indexes |
| [db/migrations/002_snapshots_indexes.sql](migrations/002_snapshots_indexes.sql) | Adds `project_snapshots.version`, partial active-project index, and `GIN` indexes on JSONB columns |
| [db/migrations/003_audit_and_assets.sql](migrations/003_audit_and_assets.sql) | Adds `project_assets` and `project_audit_logs` tables with `CHECK` constraints, unique `(project_id, storage_key)`, and JSONB/partial indexes |

### Tables Overview

- **`projects`**: Stores project metadata (`id`, `name`, `aspect_ratio`, `duration_sec`, `thumbnail_url`, `is_deleted_in_trash`, `version`) plus `clips` (`JSONB`) and `metadata` (`JSONB` for tacks, history, custom fonts). Upserts atomically increment `version`.
- **`app_settings`**: Key-value `JSONB` store (`key`, `value`, `updated_at`) for non-secret workspace preferences.
- **`project_snapshots`**: Checkpoint revisions linked to `projects(id)` with `ON DELETE CASCADE` (`label`, `source`, `clips`, `version`, `created_at`).
- **`project_assets`** *(migration 003)*: Tracks per-project media/sidecar assets (`asset_kind`, `storage_key`, `mime_type`, `byte_size`, `duration_sec`, `width`, `height`, `checksum_sha256`, `proxy_status`, `metadata`).
- **`project_audit_logs`** *(migration 003)*: Records timeline/project actions (`actor`, `action`, `entity_type`, `entity_id`, `severity`, `snapshot_version`, `details`).

## Verification Commands

```bash
# Check PostgreSQL/Neon connectivity and apply src/db/schema.sql
npm run db:check

# Run DB contract & migration assertions (plus Vercel/API contracts)
npx tsx --test src/utils/apiContracts.test.ts

# Run full deploy & DB guard script
node scripts/verify-deploy.mjs
```
