/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Pool, PoolConfig } from 'pg';

export interface DbProjectMetadata {
  tacks?: any[];
  aiHistory?: any[];
  customFonts?: string[];
  workspacePath?: string;
  [key: string]: any;
}

export interface DbProjectRecord {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  aspectRatio: string;
  durationSec: number;
  clips: any[];
  metadata?: DbProjectMetadata;
  thumbnailUrl?: string;
  isDeletedInTrash?: boolean;
  version: number;
}

export interface DbSnapshotRecord {
  id: string;
  projectId: string;
  label: string;
  source: string;
  clips: any[];
  createdAt: string;
}

export interface PostgresStatus {
  connected: boolean;
  configured: boolean;
  engine: 'postgresql';
  provider: 'neon' | 'supabase' | 'docker-postgres' | 'custom-postgres' | 'unconfigured';
  host: string;
  database: string;
  poolSize: number;
  message: string;
  error?: string;
}

export class DbNotConfiguredError extends Error {
  readonly code = 'DB_NOT_CONFIGURED';

  constructor(
    message: string = 'PostgreSQL database is not configured (set POSTGRES_URL or DATABASE_URL).'
  ) {
    super(message);
    this.name = 'DbNotConfiguredError';
  }
}

let pool: Pool | null = null;
let poolConnKey = '';
let schemaInitPromise: Promise<boolean> | null = null;

/**
 * Resolve database connection string from standard Vercel/Neon/Postgres env vars.
 */
export function resolveDatabaseConnectionInfo(): {
  connectionString: string;
  configured: boolean;
  provider: PostgresStatus['provider'];
} {
  const candidates = [
    process.env.POSTGRES_URL,
    process.env.DATABASE_URL,
    process.env.POSTGRES_PRISMA_URL,
    process.env.POSTGRES_URL_NON_POOLING,
    process.env.NEON_DATABASE_URL,
    process.env.PG_CONNECTION_STRING,
  ].filter((v): v is string => typeof v === 'string' && v.trim().length > 0);

  if (candidates.length > 0) {
    const conn = candidates[0].trim();
    const lower = conn.toLowerCase();
    const provider: PostgresStatus['provider'] = lower.includes('neon.tech')
      ? 'neon'
      : lower.includes('supabase')
      ? 'supabase'
      : lower.includes('postgres:5432') || lower.includes('localhost') || lower.includes('127.0.0.1')
      ? 'docker-postgres'
      : 'custom-postgres';
    return { connectionString: conn, configured: true, provider };
  }

  if (process.env.PGHOST && process.env.PGUSER && process.env.PGDATABASE) {
    const user = encodeURIComponent(process.env.PGUSER);
    const pass = process.env.PGPASSWORD ? `:${encodeURIComponent(process.env.PGPASSWORD)}` : '';
    const port = process.env.PGPORT || '5432';
    const host = process.env.PGHOST;
    const db = process.env.PGDATABASE;
    return {
      connectionString: `postgresql://${user}${pass}@${host}:${port}/${db}`,
      configured: true,
      provider: host.includes('neon.tech') ? 'neon' : 'custom-postgres',
    };
  }

  return {
    connectionString: '',
    configured: false,
    provider: 'unconfigured',
  };
}

/**
 * Configure and initialize PostgreSQL Connection Pool (Serverless-safe)
 */
export function getPostgresPool(): Pool {
  const { connectionString, configured } = resolveDatabaseConnectionInfo();
  if (!configured || !connectionString) {
    throw new DbNotConfiguredError();
  }
  if (pool && poolConnKey === connectionString) return pool;

  const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
  const needsSsl =
    process.env.PGSSL === 'true' ||
    connectionString.includes('sslmode=require') ||
    connectionString.includes('sslmode=verify-full') ||
    connectionString.includes('neon.tech') ||
    connectionString.includes('supabase.com') ||
    connectionString.includes('rds.amazonaws.com');

  const config: PoolConfig = {
    connectionString,
    max: isServerless ? 3 : 10,
    idleTimeoutMillis: isServerless ? 10000 : 30000,
    connectionTimeoutMillis: 6000,
  };

  if (needsSsl) {
    config.ssl = { rejectUnauthorized: false };
  }

  if (pool) {
    pool.end().catch(() => {});
  }
  pool = new Pool(config);
  poolConnKey = connectionString;

  pool.on('error', (err) => {
    console.warn('[PostgreSQL Pool Warning]:', err.message);
  });

  return pool;
}

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS projects (
  id VARCHAR(255) PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  aspect_ratio VARCHAR(32) NOT NULL DEFAULT '16:9',
  duration_sec NUMERIC(10, 3) NOT NULL DEFAULT 0,
  clips JSONB NOT NULL DEFAULT '[]'::jsonb,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  thumbnail_url TEXT,
  is_deleted_in_trash BOOLEAN NOT NULL DEFAULT FALSE,
  version INT NOT NULL DEFAULT 1
);
ALTER TABLE projects ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;
CREATE INDEX IF NOT EXISTS idx_projects_updated_at ON projects (updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_projects_is_deleted ON projects (is_deleted_in_trash);
CREATE INDEX IF NOT EXISTS idx_projects_active_updated_at ON projects (updated_at DESC) WHERE is_deleted_in_trash = FALSE;
CREATE INDEX IF NOT EXISTS idx_projects_clips_gin ON projects USING GIN (clips);
CREATE INDEX IF NOT EXISTS idx_projects_metadata_gin ON projects USING GIN (metadata);
CREATE TABLE IF NOT EXISTS app_settings (
  key VARCHAR(128) PRIMARY KEY,
  value JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS project_snapshots (
  id VARCHAR(255) PRIMARY KEY,
  project_id VARCHAR(255) NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  label VARCHAR(255) NOT NULL DEFAULT 'Checkpoint',
  source VARCHAR(64) NOT NULL DEFAULT 'manual',
  clips JSONB NOT NULL DEFAULT '[]'::jsonb,
  version INT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE project_snapshots ADD COLUMN IF NOT EXISTS version INT NOT NULL DEFAULT 1;
CREATE INDEX IF NOT EXISTS idx_project_snapshots_pid ON project_snapshots (project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_project_snapshots_pid_version ON project_snapshots (project_id, version DESC);
CREATE INDEX IF NOT EXISTS idx_project_snapshots_clips_gin ON project_snapshots USING GIN (clips);
CREATE TABLE IF NOT EXISTS project_assets (
  id VARCHAR(255) PRIMARY KEY,
  project_id VARCHAR(255) NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  asset_kind VARCHAR(32) NOT NULL DEFAULT 'video',
  name VARCHAR(255) NOT NULL,
  storage_key TEXT NOT NULL,
  mime_type VARCHAR(128) NOT NULL DEFAULT 'application/octet-stream',
  byte_size BIGINT NOT NULL DEFAULT 0,
  duration_sec NUMERIC(10, 3) NOT NULL DEFAULT 0,
  width INT,
  height INT,
  checksum_sha256 CHAR(64),
  proxy_status VARCHAR(32) NOT NULL DEFAULT 'none',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_project_assets_project_storage UNIQUE (project_id, storage_key)
);
CREATE TABLE IF NOT EXISTS project_audit_logs (
  id VARCHAR(255) PRIMARY KEY,
  project_id VARCHAR(255) NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  actor VARCHAR(128) NOT NULL DEFAULT 'studio_user',
  action VARCHAR(64) NOT NULL,
  entity_type VARCHAR(64) NOT NULL DEFAULT 'timeline',
  entity_id VARCHAR(255),
  severity VARCHAR(16) NOT NULL DEFAULT 'info',
  snapshot_version INT,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_project_assets_pid_created ON project_assets (project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_project_audit_logs_pid_created ON project_audit_logs (project_id, created_at DESC);
`;

/**
 * Initialize PostgreSQL Schema safely (idempotent across serverless invocations)
 */
export async function initPostgresDatabase(force: boolean = false): Promise<boolean> {
  const { configured, connectionString } = resolveDatabaseConnectionInfo();
  if (!configured || !connectionString) {
    schemaInitPromise = null;
    return false;
  }
  if (poolConnKey && poolConnKey !== connectionString) {
    schemaInitPromise = null;
  }
  if (!force && schemaInitPromise) {
    return schemaInitPromise;
  }

  schemaInitPromise = (async () => {
    const p = getPostgresPool();
    try {
      const client = await p.connect();
      try {
        await client.query(SCHEMA_SQL);
        return true;
      } finally {
        client.release();
      }
    } catch (err: any) {
      schemaInitPromise = null;
      console.warn(
        '[PostgreSQL Notice]: Could not connect to PostgreSQL database (' +
          (err?.message || 'unknown error') +
          '). Using fallback local project storage until PostgreSQL is available.'
      );
      return false;
    }
  })();

  return schemaInitPromise;
}

/**
 * Fast-fail guard ensuring PostgreSQL is configured and initialized before running queries.
 */
export async function ensureDbReady(): Promise<Pool> {
  const { configured } = resolveDatabaseConnectionInfo();
  if (!configured) {
    throw new DbNotConfiguredError();
  }
  const ready = await initPostgresDatabase();
  if (!ready) {
    throw new Error('PostgreSQL database connection unavailable');
  }
  return getPostgresPool();
}

/**
 * Check Current PostgreSQL / Neon Connection Health
 */
export async function getPostgresStatus(): Promise<PostgresStatus> {
  const { connectionString, configured, provider } = resolveDatabaseConnectionInfo();
  if (!configured || !connectionString) {
    return {
      connected: false,
      configured: false,
      engine: 'postgresql',
      provider: 'unconfigured',
      host: 'none',
      database: 'none',
      poolSize: 0,
      message: process.env.VERCEL
        ? 'No POSTGRES_URL or DATABASE_URL configured on Vercel; connect Neon Postgres in Vercel Storage.'
        : 'No POSTGRES_URL or DATABASE_URL configured; connect Neon Postgres or set DATABASE_URL.',
    };
  }

  let host = 'localhost';
  let dbName = 'tdocut_db';

  try {
    const url = new URL(connectionString.replace(/^postgres(ql)?:\/\//i, 'http://'));
    host = url.hostname;
    dbName = url.pathname.replace(/^\//, '') || 'tdocut_db';
  } catch {
    // Ignore URL parse error
  }

  const p = getPostgresPool();
  try {
    const ready = await initPostgresDatabase();
    if (!ready) {
      throw new Error('Schema initialization failed');
    }
    const client = await p.connect();
    try {
      await client.query('SELECT 1');
    } finally {
      client.release();
    }
    return {
      connected: true,
      configured,
      engine: 'postgresql',
      provider,
      host,
      database: dbName,
      poolSize: p.totalCount,
      message:
        provider === 'neon'
          ? 'Neon PostgreSQL serverless database connected.'
          : 'PostgreSQL database connected and operational.',
    };
  } catch (err: any) {
    return {
      connected: false,
      configured,
      engine: 'postgresql',
      provider,
      host,
      database: dbName,
      poolSize: 0,
      message: 'PostgreSQL database disconnected: ' + (err?.message || 'error'),
      error: err?.message,
    };
  }
}

function mapProjectRow(r: any): DbProjectRecord {
  const parseJson = (val: any, fallback: any) => {
    if (typeof val === 'string') {
      try {
        return JSON.parse(val);
      } catch {
        return fallback;
      }
    }
    return val ?? fallback;
  };
  return {
    id: String(r.id),
    name: String(r.name),
    createdAt: new Date(r.createdAt).toISOString(),
    updatedAt: new Date(r.updatedAt).toISOString(),
    aspectRatio: String(r.aspectRatio || '16:9'),
    durationSec: Number(r.durationSec || 0),
    clips: parseJson(r.clips, []),
    metadata: parseJson(r.metadata, {}),
    thumbnailUrl: r.thumbnailUrl || undefined,
    isDeletedInTrash: Boolean(r.isDeletedInTrash),
    version: Number(r.version || 1),
  };
}

/**
 * Retrieve All Projects from PostgreSQL
 */
export async function getAllProjectsFromDb(): Promise<DbProjectRecord[]> {
  const p = await ensureDbReady();
  const res = await p.query(`
    SELECT
      id,
      name,
      created_at AS "createdAt",
      updated_at AS "updatedAt",
      aspect_ratio AS "aspectRatio",
      duration_sec::float AS "durationSec",
      clips,
      metadata,
      thumbnail_url AS "thumbnailUrl",
      is_deleted_in_trash AS "isDeletedInTrash",
      version
    FROM projects
    ORDER BY updated_at DESC;
  `);

  return res.rows.map(mapProjectRow);
}

/**
 * Retrieve Single Project by ID from PostgreSQL
 */
export async function getProjectByIdFromDb(id: string): Promise<DbProjectRecord | null> {
  const p = await ensureDbReady();
  const res = await p.query(
    `
    SELECT
      id,
      name,
      created_at AS "createdAt",
      updated_at AS "updatedAt",
      aspect_ratio AS "aspectRatio",
      duration_sec::float AS "durationSec",
      clips,
      metadata,
      thumbnail_url AS "thumbnailUrl",
      is_deleted_in_trash AS "isDeletedInTrash",
      version
    FROM projects
    WHERE id = $1;
  `,
    [id]
  );

  if (res.rows.length === 0) return null;
  return mapProjectRow(res.rows[0]);
}

/**
 * Save or Update (Upsert) Project in PostgreSQL with atomic version increment
 */
export async function upsertProjectToDb(proj: DbProjectRecord): Promise<number> {
  const p = await ensureDbReady();
  const clipsJson = JSON.stringify(Array.isArray(proj.clips) ? proj.clips : []);
  const metadataJson = JSON.stringify(proj.metadata && typeof proj.metadata === 'object' ? proj.metadata : {});
  const now = new Date().toISOString();
  const initialVersion = Math.max(1, Math.floor(Number(proj.version) || 1));

  const res = await p.query(
    `
    INSERT INTO projects (
      id,
      name,
      created_at,
      updated_at,
      aspect_ratio,
      duration_sec,
      clips,
      metadata,
      thumbnail_url,
      is_deleted_in_trash,
      version
    ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10, $11)
    ON CONFLICT (id) DO UPDATE SET
      name = EXCLUDED.name,
      updated_at = EXCLUDED.updated_at,
      aspect_ratio = EXCLUDED.aspect_ratio,
      duration_sec = EXCLUDED.duration_sec,
      clips = EXCLUDED.clips,
      metadata = EXCLUDED.metadata,
      thumbnail_url = EXCLUDED.thumbnail_url,
      is_deleted_in_trash = EXCLUDED.is_deleted_in_trash,
      version = projects.version + 1
    RETURNING version;
  `,
    [
      proj.id,
      proj.name,
      proj.createdAt || now,
      now,
      proj.aspectRatio || '16:9',
      Number(proj.durationSec) || 0,
      clipsJson,
      metadataJson,
      proj.thumbnailUrl || null,
      Boolean(proj.isDeletedInTrash),
      initialVersion,
    ]
  );

  return Number(res.rows[0]?.version ?? initialVersion);
}

/**
 * Permanently Delete Project from PostgreSQL
 */
export async function deleteProjectFromDb(id: string): Promise<void> {
  const p = await ensureDbReady();
  await p.query('DELETE FROM projects WHERE id = $1', [id]);
}

/**
 * Move to Trash or Restore Project in PostgreSQL
 */
export async function setProjectTrashStatusInDb(id: string, isDeleted: boolean): Promise<void> {
  const p = await ensureDbReady();
  await p.query(
    'UPDATE projects SET is_deleted_in_trash = $2, updated_at = NOW() WHERE id = $1',
    [id, isDeleted]
  );
}

/**
 * Duplicate Existing Project in PostgreSQL
 */
export async function duplicateProjectInDb(
  id: string,
  newId: string,
  copyLabel: string = 'Bản sao'
): Promise<DbProjectRecord | null> {
  const source = await getProjectByIdFromDb(id);
  if (!source) return null;

  const duplicatedName = `${source.name} (${copyLabel})`;
  const now = new Date().toISOString();
  const duplicatedClips = source.clips.map((c: any) => ({
    ...c,
    id: `clip_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
  }));

  const newRecord: DbProjectRecord = {
    ...source,
    id: newId,
    name: duplicatedName,
    createdAt: now,
    updatedAt: now,
    clips: duplicatedClips,
    isDeletedInTrash: false,
    version: 1,
  };

  newRecord.version = await upsertProjectToDb(newRecord);
  return newRecord;
}

/**
 * Persistent Studio Settings CRUD (app_settings table)
 */
export async function getAllSettingsFromDb(): Promise<Record<string, any>> {
  const p = await ensureDbReady();
  const res = await p.query('SELECT key, value FROM app_settings ORDER BY key ASC');
  const out: Record<string, any> = {};
  for (const row of res.rows) {
    out[String(row.key)] = row.value;
  }
  return out;
}

export async function getSettingFromDb(key: string): Promise<any | null> {
  const p = await ensureDbReady();
  const res = await p.query('SELECT value FROM app_settings WHERE key = $1', [key]);
  return res.rows.length > 0 ? res.rows[0].value : null;
}

export async function upsertSettingToDb(key: string, value: any): Promise<void> {
  const p = await ensureDbReady();
  await p.query(
    `
    INSERT INTO app_settings (key, value, updated_at)
    VALUES ($1, $2::jsonb, NOW())
    ON CONFLICT (key) DO UPDATE SET
      value = EXCLUDED.value,
      updated_at = NOW();
  `,
    [key, JSON.stringify(value ?? {})]
  );
}

export async function saveProjectSnapshotInDb(snapshot: Omit<DbSnapshotRecord, 'createdAt'>): Promise<void> {
  const p = await ensureDbReady();
  await p.query(
    `
    INSERT INTO project_snapshots (id, project_id, label, source, clips)
    VALUES ($1, $2, $3, $4, $5::jsonb)
    ON CONFLICT (id) DO UPDATE SET
      label = EXCLUDED.label,
      source = EXCLUDED.source,
      clips = EXCLUDED.clips;
  `,
    [snapshot.id, snapshot.projectId, snapshot.label, snapshot.source, JSON.stringify(snapshot.clips || [])]
  );
}

export async function getProjectSnapshotsFromDb(projectId: string, limit: number = 20): Promise<DbSnapshotRecord[]> {
  const p = await ensureDbReady();
  const res = await p.query(
    `
    SELECT
      id,
      project_id AS "projectId",
      label,
      source,
      clips,
      created_at AS "createdAt"
    FROM project_snapshots
    WHERE project_id = $1
    ORDER BY created_at DESC
    LIMIT $2;
  `,
    [projectId, Math.max(1, Math.min(50, limit))]
  );
  return res.rows.map((r) => ({
    id: String(r.id),
    projectId: String(r.projectId),
    label: String(r.label),
    source: String(r.source),
    clips: typeof r.clips === 'string' ? JSON.parse(r.clips) : r.clips || [],
    createdAt: new Date(r.createdAt).toISOString(),
  }));
}
