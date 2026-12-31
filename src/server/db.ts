/**
 * @license
 * SPDX-License-Identifier: MIT
 */

import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import pg from 'pg';
import type { Pool as PoolInstance, PoolConfig } from 'pg';

export const ALL_ADMIN_PERMISSIONS = [
  'view_users',
  'manage_users',
  'reset_passwords',
  'delete_users',
  'manage_projects',
  'view_system',
  'appoint_admins',
] as const;

export type AdminPermissionKey = (typeof ALL_ADMIN_PERMISSIONS)[number];
export type AdminRoleKind = 'primary' | 'co_admin';

export interface AdminAccessContext {
  isAdmin: boolean;
  isPrimaryAdmin: boolean;
  role: AdminRoleKind | null;
  permissions: AdminPermissionKey[];
  ownerEmail: string;
  ownerUserId: string | null;
}

export interface DbAdminRoleRow {
  userId: string;
  email: string;
  name: string;
  image: string | null;
  role: AdminRoleKind;
  permissions: AdminPermissionKey[];
  appointedByUserId: string | null;
  appointedByEmail: string | null;
  verifiedAt: string;
  updatedAt: string;
}

export interface DbPendingAdminAction {
  id: string;
  actionType: 'co_admin_invite' | 'primary_transfer';
  status: 'pending' | 'completed' | 'cancelled';
  fromUserId: string;
  fromEmail: string;
  targetUserId: string;
  targetEmail: string;
  targetName: string | null;
  permissions: AdminPermissionKey[];
  keepOldAsCoAdmin: boolean;
  sourceConfirmed: boolean;
  targetConfirmed: boolean;
  expiresAt: string;
  createdAt: string;
}

const { Pool } = pg;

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
  userId?: string;
}

export interface DbAdminUserRow {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  image?: string | null;
  providers: string[];
  hasPassword: boolean;
  projectCount: number;
  trashCount?: number;
  sessionCount?: number;
  storageBytes?: number;
  lastActiveAt?: string | null;
  createdAt: string;
  adminRole?: AdminRoleKind | null;
  adminPermissions?: AdminPermissionKey[];
}

export interface DbAdminProjectRow {
  id: string;
  name: string;
  ownerId?: string | null;
  ownerName?: string | null;
  ownerEmail?: string | null;
  aspectRatio: string;
  durationSec: number;
  clipCount: number;
  chunkBytes: number;
  isDeletedInTrash: boolean;
  version: number;
  updatedAt: string;
}

export interface DbFullAdminDashboard {
  stats: {
    totalUsers: number;
    googleUsers: number;
    emailUsers: number;
    verifiedUsers: number;
    totalProjects: number;
    trashProjects: number;
    orphanProjects: number;
    rawProjects: number;
    activeSessions: number;
    totalDbBytes: number;
    chunkBytes: number;
    projectJsonBytes: number;
    snapshotBytes: number;
  };
  users: DbAdminUserRow[];
  projects: DbAdminProjectRow[];
  recentAuditLogs: DbAuditLogRecord[];
  primaryOwnerEmail: string;
  primaryOwnerUserId: string | null;
  adminRoles: DbAdminRoleRow[];
  pendingActions: DbPendingAdminAction[];
}

export interface DbSnapshotRecord {
  id: string;
  projectId: string;
  label: string;
  source: string;
  clips: any[];
  createdAt: string;
}

export interface DbProjectAssetRecord {
  id: string;
  projectId: string;
  assetKind: 'video' | 'audio' | 'image' | 'subtitle' | 'proxy' | 'thumbnail_strip' | 'waveform' | 'lut' | 'other';
  name: string;
  storageKey: string;
  mimeType: string;
  byteSize: number;
  durationSec: number;
  width?: number;
  height?: number;
  proxyStatus: 'none' | 'pending' | 'ready' | 'failed';
  metadata?: Record<string, any>;
  createdAt: string;
  updatedAt: string;
}

export interface DbAuditLogRecord {
  id: string;
  projectId: string;
  actor: string;
  action: string;
  entityType: string;
  entityId?: string;
  severity: 'info' | 'warn' | 'error';
  snapshotVersion?: number;
  details?: Record<string, any>;
  createdAt: string;
}

export interface DbWorkspaceUserRecord {
  id: string;
  displayName: string;
  email?: string;
  deviceLabel?: string;
  role: string;
  metadata?: Record<string, any>;
  createdAt: string;
  lastSeenAt: string;
  projectCount?: number;
  activeProjectCount?: number;
  totalDurationSec?: number;
  assetCount?: number;
}

export interface DbAdminOverview {
  counts: {
    users: number;
    projects: number;
    activeProjects: number;
    trashProjects: number;
    snapshots: number;
    assets: number;
    auditLogs: number;
    settings: number;
  };
  users: DbWorkspaceUserRecord[];
  projects: Array<{
    id: string;
    name: string;
    workspaceId?: string;
    aspectRatio: string;
    durationSec: number;
    clipCount: number;
    isDeletedInTrash: boolean;
    version: number;
    updatedAt: string;
  }>;
  recentAuditLogs: DbAuditLogRecord[];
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

let pool: PoolInstance | null = null;
let poolConnKey = '';
let schemaInitPromise: Promise<boolean> | null = null;

function isHostOrSubdomain(hostname: string, domain: string): boolean {
  const h = hostname.trim().toLowerCase();
  const d = domain.trim().toLowerCase();
  return h === d || h.endsWith(`.${d}`);
}

function parsePostgresConnectionHost(connectionString: string): {
  host: string;
  port: string;
  sslMode: string;
} {
  try {
    const parsed = new URL(connectionString);
    return {
      host: parsed.hostname.toLowerCase(),
      port: parsed.port || '',
      sslMode: (parsed.searchParams.get('sslmode') || '').toLowerCase(),
    };
  } catch {
    return { host: '', port: '', sslMode: '' };
  }
}

/**
 * Resolve database connection string from standard Vercel/Neon/Postgres env vars.
 */
export function resolveDatabaseConnectionInfo(): {
  connectionString: string;
  configured: boolean;
  provider: PostgresStatus['provider'];
} {
  const dynamicPrefixedUrls = Object.entries(process.env)
    .filter(([k, v]) =>
      /^(?:[A-Z0-9_]+_)?(?:POSTGRES_URL|DATABASE_URL|DATABASE_URL_UNPOOLED|POSTGRES_PRISMA_URL)$/i.test(k) &&
      typeof v === 'string' &&
      v.trim().length > 0
    )
    .map(([, v]) => v);

  const candidates = [
    process.env.POSTGRES_URL,
    process.env.DATABASE_URL,
    process.env.DATABASE_URL_UNPOOLED,
    process.env.POSTGRES_PRISMA_URL,
    process.env.POSTGRES_URL_NON_POOLING,
    process.env.NEON_DATABASE_URL,
    process.env.PG_CONNECTION_STRING,
    ...dynamicPrefixedUrls,
  ].filter((v): v is string => typeof v === 'string' && v.trim().length > 0);

  if (candidates.length > 0) {
    const conn = candidates[0].trim();
    const { host, port } = parsePostgresConnectionHost(conn);
    const provider: PostgresStatus['provider'] = isHostOrSubdomain(host, 'neon.tech')
      ? 'neon'
      : isHostOrSubdomain(host, 'supabase.co') || isHostOrSubdomain(host, 'supabase.com')
      ? 'supabase'
      : (host === 'postgres' && (!port || port === '5432')) ||
        host === 'localhost' ||
        host === '127.0.0.1'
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
      provider: isHostOrSubdomain(host, 'neon.tech') ? 'neon' : 'custom-postgres',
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
export function getPostgresPool(): PoolInstance {
  const { connectionString, configured } = resolveDatabaseConnectionInfo();
  if (!configured || !connectionString) {
    throw new DbNotConfiguredError();
  }
  if (pool && poolConnKey === connectionString) return pool;

  const { host, sslMode } = parsePostgresConnectionHost(connectionString);
  const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
  const needsSsl =
    process.env.PGSSL === 'true' ||
    sslMode === 'require' ||
    sslMode === 'verify-full' ||
    isHostOrSubdomain(host, 'neon.tech') ||
    isHostOrSubdomain(host, 'supabase.com') ||
    isHostOrSubdomain(host, 'supabase.co') ||
    isHostOrSubdomain(host, 'rds.amazonaws.com');

  const config: PoolConfig = {
    connectionString,
    max: isServerless ? 3 : 10,
    idleTimeoutMillis: isServerless ? 10000 : 30000,
    connectionTimeoutMillis: 6000,
  };

  if (needsSsl) {
    config.ssl = {
      rejectUnauthorized: process.env.PG_SSL_REJECT_UNAUTHORIZED === 'false' ? false : true,
    };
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
CREATE TABLE IF NOT EXISTS user_workspaces (
  id VARCHAR(255) PRIMARY KEY,
  display_name VARCHAR(255) NOT NULL DEFAULT 'Studio User',
  email VARCHAR(255),
  device_label VARCHAR(255),
  role VARCHAR(64) NOT NULL DEFAULT 'creator',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE projects ADD COLUMN IF NOT EXISTS workspace_id VARCHAR(255);
CREATE INDEX IF NOT EXISTS idx_projects_workspace_id ON projects (workspace_id);
CREATE INDEX IF NOT EXISTS idx_user_workspaces_last_seen ON user_workspaces (last_seen_at DESC);
CREATE TABLE IF NOT EXISTS "user" (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  "emailVerified" BOOLEAN NOT NULL DEFAULT FALSE,
  image TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS "session" (
  id TEXT PRIMARY KEY,
  "expiresAt" TIMESTAMPTZ NOT NULL,
  token TEXT NOT NULL UNIQUE,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "ipAddress" TEXT,
  "userAgent" TEXT,
  "userId" TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS "account" (
  id TEXT PRIMARY KEY,
  "accountId" TEXT NOT NULL,
  "providerId" TEXT NOT NULL,
  "userId" TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  "accessToken" TEXT,
  "refreshToken" TEXT,
  "idToken" TEXT,
  "accessTokenExpiresAt" TIMESTAMPTZ,
  "refreshTokenExpiresAt" TIMESTAMPTZ,
  scope TEXT,
  password TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS "verification" (
  id TEXT PRIMARY KEY,
  identifier TEXT NOT NULL,
  value TEXT NOT NULL,
  "expiresAt" TIMESTAMPTZ NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_session_user_id ON "session" ("userId");
CREATE INDEX IF NOT EXISTS idx_account_user_id ON "account" ("userId");
CREATE INDEX IF NOT EXISTS idx_verification_identifier ON "verification" (identifier);
ALTER TABLE projects ADD COLUMN IF NOT EXISTS user_id TEXT;
ALTER TABLE app_settings ADD COLUMN IF NOT EXISTS user_id TEXT;
CREATE INDEX IF NOT EXISTS idx_projects_user_id ON projects (user_id);
CREATE INDEX IF NOT EXISTS idx_app_settings_user_id ON app_settings (user_id);
CREATE TABLE IF NOT EXISTS project_asset_chunks (
  project_id VARCHAR(255) NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  storage_key TEXT NOT NULL,
  chunk_index INT NOT NULL,
  total_chunks INT NOT NULL DEFAULT 1,
  mime_type VARCHAR(128) NOT NULL DEFAULT 'application/octet-stream',
  byte_size BIGINT NOT NULL DEFAULT 0,
  chunk_data BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (project_id, storage_key, chunk_index)
);
CREATE INDEX IF NOT EXISTS idx_project_asset_chunks_pid_key ON project_asset_chunks (project_id, storage_key);
CREATE TABLE IF NOT EXISTS admin_roles (
  user_id TEXT PRIMARY KEY REFERENCES "user"(id) ON DELETE CASCADE,
  role VARCHAR(32) NOT NULL DEFAULT 'co_admin',
  permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
  appointed_by_user_id TEXT,
  appointed_by_email TEXT,
  verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS admin_pending_actions (
  id VARCHAR(128) PRIMARY KEY,
  action_type VARCHAR(32) NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'pending',
  from_user_id TEXT NOT NULL,
  from_email TEXT NOT NULL,
  target_user_id TEXT NOT NULL,
  target_email TEXT NOT NULL,
  permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
  keep_old_as_co_admin BOOLEAN NOT NULL DEFAULT TRUE,
  source_otp_hash TEXT,
  target_otp_hash TEXT NOT NULL,
  source_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  target_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_admin_pending_target ON admin_pending_actions (LOWER(target_email), status);
CREATE INDEX IF NOT EXISTS idx_admin_pending_from ON admin_pending_actions (LOWER(from_email), status);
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
export async function ensureDbReady(): Promise<PoolInstance> {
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
    ...(r.userId ? { userId: String(r.userId) } : {}),
  };
}

/**
 * Retrieve Projects from PostgreSQL (scoped by authenticated userId when present, or workspaceId)
 */
export async function getAllProjectsFromDb(
  workspaceId?: string,
  userId?: string
): Promise<DbProjectRecord[]> {
  const p = await ensureDbReady();
  const cleanUserId = typeof userId === 'string' ? userId.trim() : '';
  const cleanWs = typeof workspaceId === 'string' ? workspaceId.trim() : '';

  if (cleanUserId) {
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
        version,
        user_id AS "userId"
      FROM projects
      WHERE COALESCE(NULLIF(user_id, ''), NULLIF(metadata->>'userId', ''), '') = $1
      ORDER BY updated_at DESC;
    `,
      [cleanUserId]
    );
    return res.rows.map(mapProjectRow);
  }

  const res = cleanWs
    ? await p.query(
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
      version,
      user_id AS "userId"
    FROM projects
    WHERE COALESCE(NULLIF(workspace_id, ''), NULLIF(metadata->>'workspaceId', ''), '') = $1
    ORDER BY updated_at DESC;
  `,
        [cleanWs]
      )
    : await p.query(`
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
      version,
      user_id AS "userId"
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
      version,
      user_id AS "userId"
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
export async function upsertProjectToDb(
  proj: DbProjectRecord,
  authUserId?: string,
  options?: { allowClaimOrphan?: boolean }
): Promise<number> {
  const p = await ensureDbReady();
  const clipsJson = JSON.stringify(Array.isArray(proj.clips) ? proj.clips : []);
  const metaObj = proj.metadata && typeof proj.metadata === 'object' ? { ...proj.metadata } : {};
  const resolvedUserId =
    (typeof authUserId === 'string' && authUserId.trim()) ||
    (typeof proj.userId === 'string' && proj.userId.trim()) ||
    (typeof metaObj.userId === 'string' && metaObj.userId.trim()) ||
    null;
  if (resolvedUserId) {
    metaObj.userId = resolvedUserId;
  }
  const workspaceId = typeof metaObj.workspaceId === 'string' && metaObj.workspaceId.trim()
    ? metaObj.workspaceId.trim().slice(0, 255)
    : null;
  const metadataJson = JSON.stringify(metaObj);
  const now = new Date().toISOString();
  proj.updatedAt = now;
  const initialVersion = Math.max(1, Math.floor(Number(proj.version) || 1));

  if (workspaceId) {
    void upsertWorkspaceUserInDb({ id: workspaceId }).catch(() => {});
  }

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
      version,
      workspace_id,
      user_id
    ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10, $11, $12, $13)
    ON CONFLICT (id) DO UPDATE SET
      name = EXCLUDED.name,
      updated_at = EXCLUDED.updated_at,
      aspect_ratio = EXCLUDED.aspect_ratio,
      duration_sec = EXCLUDED.duration_sec,
      clips = EXCLUDED.clips,
      metadata = EXCLUDED.metadata,
      thumbnail_url = EXCLUDED.thumbnail_url,
      is_deleted_in_trash = EXCLUDED.is_deleted_in_trash,
      workspace_id = COALESCE(EXCLUDED.workspace_id, projects.workspace_id),
      user_id = COALESCE(EXCLUDED.user_id, projects.user_id),
      version = projects.version + 1
    WHERE (
      COALESCE(NULLIF(projects.user_id, ''), NULLIF(projects.metadata->>'userId', ''), '') = COALESCE($13, '')
      OR ($14::boolean = TRUE AND COALESCE(NULLIF(projects.user_id, ''), NULLIF(projects.metadata->>'userId', ''), '') = '')
    )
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
      workspaceId,
      resolvedUserId,
      Boolean(options?.allowClaimOrphan),
    ]
  );

  if (res.rows.length === 0) {
    const err = new Error('Forbidden: Project belongs to another account') as Error & { statusCode?: number };
    err.statusCode = 403;
    throw err;
  }
  const nextVersion = Number(res.rows[0]?.version ?? initialVersion);
  await syncProjectAssetsFromProjectInDb(proj).catch(() => {});
  void logProjectAuditInDb({
    projectId: proj.id,
    action: 'save',
    entityType: 'project',
    entityId: proj.id,
    snapshotVersion: nextVersion,
    details: { name: proj.name, clipCount: Array.isArray(proj.clips) ? proj.clips.length : 0 },
  }).catch(() => {});
  return nextVersion;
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
  void logProjectAuditInDb({
    projectId: id,
    action: isDeleted ? 'trash' : 'restore',
    entityType: 'project',
    entityId: id,
  }).catch(() => {});
}

/**
 * Duplicate Existing Project in PostgreSQL
 */
export async function duplicateProjectInDb(
  id: string,
  newId: string,
  copyLabel: string = 'Bản sao',
  customName?: string
): Promise<DbProjectRecord | null> {
  const source = await getProjectByIdFromDb(id);
  if (!source) return null;

  const duplicatedName = (customName && customName.trim()) || `${source.name} (${copyLabel})`;
  const now = new Date().toISOString();
  const idMap = new Map<string, string>();
  const duplicatedClips = source.clips.map((c: any, idx: number) => {
    const freshId = `clip_${Date.now()}_${idx}_${randomBytes(4).toString('hex')}`;
    if (c?.id) idMap.set(String(c.id), freshId);
    return { ...c, id: freshId };
  });

  const newRecord: DbProjectRecord = {
    ...source,
    id: newId,
    name: duplicatedName,
    createdAt: now,
    updatedAt: now,
    clips: duplicatedClips.map((c: any) =>
      c.linkedClipId && idMap.has(c.linkedClipId) ? { ...c, linkedClipId: idMap.get(c.linkedClipId) } : c
    ),
    isDeletedInTrash: false,
    version: 1,
  };

  const dupPool = await ensureDbReady();
  const client = await dupPool.connect();
  try {
    await client.query('BEGIN');
    const resolvedUserId = (source.userId || newRecord.metadata?.userId || '').trim() || null;
    const workspaceId = (newRecord.metadata?.workspaceId || '').trim() || null;
    const insertRes = await client.query(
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
        version,
        workspace_id,
        user_id
      ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10, 1, $11, $12)
      RETURNING version;
      `,
      [
        newRecord.id,
        newRecord.name,
        newRecord.createdAt,
        newRecord.updatedAt,
        newRecord.aspectRatio || '16:9',
        Number(newRecord.durationSec) || 0,
        JSON.stringify(newRecord.clips || []),
        JSON.stringify({ ...(newRecord.metadata || {}), ...(resolvedUserId ? { userId: resolvedUserId } : {}) }),
        newRecord.thumbnailUrl || null,
        false,
        workspaceId,
        resolvedUserId,
      ]
    );
    newRecord.version = Number(insertRes.rows[0]?.version || 1);
    await client.query(
      `
      INSERT INTO project_asset_chunks (
        project_id, storage_key, chunk_index, total_chunks, mime_type, byte_size, chunk_data, created_at
      )
      SELECT
        $2, storage_key, chunk_index, total_chunks, mime_type, byte_size, chunk_data, NOW()
      FROM project_asset_chunks
      WHERE project_id = $1
      ON CONFLICT (project_id, storage_key, chunk_index) DO NOTHING;
      `,
      [id, newId]
    );
    await client.query('COMMIT');
  } catch (err: any) {
    await client.query('ROLLBACK').catch(() => {});
    if (err?.code === '23505') {
      const conflictErr = new Error('Target project id already exists') as Error & { statusCode?: number };
      conflictErr.statusCode = 409;
      throw conflictErr;
    }
    throw err;
  } finally {
    client.release();
  }
  return newRecord;
}

/**
 * Persistent Studio Settings CRUD (app_settings table)
 */
function normalizeScopedUserPrefix(userId?: string): string {
  const raw = typeof userId === 'string' ? userId.trim() : '';
  if (!raw) return '';
  if (raw.length <= 56) return raw;
  return `h_${createHash('sha256').update(raw).digest('hex').slice(0, 32)}`;
}

function formatScopedSettingKey(rawKey: string, userId?: string): string {
  const cleanKey = rawKey.trim().slice(0, 64);
  const cleanUid = normalizeScopedUserPrefix(userId);
  return cleanUid ? `u:${cleanUid}:${cleanKey}` : cleanKey;
}

function escapeSqlLikePattern(raw: string): string {
  return raw.replace(/[\\%_]/g, '\\$&');
}

export async function getAllSettingsFromDb(userId?: string): Promise<Record<string, any>> {
  const p = await ensureDbReady();
  const rawUid = typeof userId === 'string' ? userId.trim() : '';
  const cleanUid = normalizeScopedUserPrefix(rawUid);
  const prefix = cleanUid ? `u:${cleanUid}:` : '';
  const res = rawUid
    ? await p.query(
        `SELECT key, value FROM app_settings WHERE user_id = $1 OR key LIKE $2 ESCAPE '\\' ORDER BY key ASC`,
        [rawUid, `${escapeSqlLikePattern(prefix)}%`]
      )
    : await p.query('SELECT key, value FROM app_settings WHERE user_id IS NULL ORDER BY key ASC');
  const out: Record<string, any> = {};
  for (const row of res.rows) {
    const fullKey = String(row.key);
    const shortKey = prefix && fullKey.startsWith(prefix) ? fullKey.slice(prefix.length) : fullKey;
    out[shortKey] = row.value;
  }
  return out;
}

export async function getSettingFromDb(key: string, userId?: string): Promise<any | null> {
  const p = await ensureDbReady();
  const scopedKey = formatScopedSettingKey(key, userId);
  const res = await p.query('SELECT value FROM app_settings WHERE key = $1', [scopedKey]);
  return res.rows.length > 0 ? res.rows[0].value : null;
}

export async function upsertSettingToDb(key: string, value: any, userId?: string): Promise<void> {
  const p = await ensureDbReady();
  const cleanUid = typeof userId === 'string' && userId.trim() ? userId.trim() : null;
  const scopedKey = formatScopedSettingKey(key, cleanUid || undefined);
  await p.query(
    `
    INSERT INTO app_settings (key, value, user_id, updated_at)
    VALUES ($1, $2::jsonb, $3, NOW())
    ON CONFLICT (key) DO UPDATE SET
      value = EXCLUDED.value,
      user_id = COALESCE(EXCLUDED.user_id, app_settings.user_id),
      updated_at = NOW();
  `,
    [scopedKey, JSON.stringify(value ?? {}), cleanUid]
  );
}

export async function saveProjectSnapshotInDb(snapshot: Omit<DbSnapshotRecord, 'createdAt'>): Promise<void> {
  const p = await ensureDbReady();
  const snapRes = await p.query(
    `
    INSERT INTO project_snapshots (id, project_id, label, source, clips)
    VALUES ($1, $2, $3, $4, $5::jsonb)
    ON CONFLICT (id) DO UPDATE SET
      label = EXCLUDED.label,
      source = EXCLUDED.source,
      clips = EXCLUDED.clips
    WHERE project_snapshots.project_id = EXCLUDED.project_id
    RETURNING id;
  `,
    [snapshot.id, snapshot.projectId, snapshot.label, snapshot.source, JSON.stringify(snapshot.clips || [])]
  );
  if (snapRes.rows.length === 0) {
    const err = new Error('Forbidden: Snapshot belongs to another project') as Error & { statusCode?: number };
    err.statusCode = 403;
    throw err;
  }
  void logProjectAuditInDb({
    projectId: snapshot.projectId,
    action: 'snapshot',
    entityType: 'snapshot',
    entityId: snapshot.id,
    details: { label: snapshot.label, source: snapshot.source },
  }).catch(() => {});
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

function inferDbAssetKind(clip: any): DbProjectAssetRecord['assetKind'] {
  if (clip?.subtitleText !== undefined) return 'subtitle';
  if (clip?.mediaKind === 'audio' || clip?.trackIndex === 1 || clip?.trackIndex === 7) return 'audio';
  if (clip?.mediaKind === 'image') return 'image';
  return 'video';
}

export async function syncProjectAssetsFromProjectInDb(proj: DbProjectRecord): Promise<void> {
  const p = await ensureDbReady();
  const clips = Array.isArray(proj.clips) ? proj.clips : [];
  const seenKeys = new Set<string>();
  const assetEntries: Array<{
    id: string;
    assetKind: DbProjectAssetRecord['assetKind'];
    name: string;
    storageKey: string;
    mimeType: string;
    byteSize: number;
    durationSec: number;
    width: number | null;
    height: number | null;
    proxyStatus: DbProjectAssetRecord['proxyStatus'];
    metadata: Record<string, any>;
  }> = [];

  for (const c of clips) {
    if (!c || typeof c !== 'object') continue;
    const rawKey = String(c.mediaStorageKey || c.filePath || c.mediaUrl || '').trim();
    if (!rawKey) continue;
    if (seenKeys.has(rawKey)) continue;
    seenKeys.add(rawKey);
    const kind = inferDbAssetKind(c);
    const portableUrl =
      typeof c?.metadata?.portableDataUrl === 'string' && c.metadata.portableDataUrl.startsWith('data:')
        ? c.metadata.portableDataUrl
        : undefined;
    assetEntries.push({
      id: `asset_${proj.id}_${rawKey.replace(/[^a-zA-Z0-9_-]/g, '_').slice(-48)}`,
      assetKind: kind,
      name: String(c.name || rawKey).trim() || 'media',
      storageKey: rawKey,
      mimeType: String(
        c?.metadata?.mimeType ||
          (kind === 'audio' ? 'audio/mpeg' : kind === 'image' ? 'image/png' : 'video/mp4')
      ),
      byteSize: Math.max(0, Math.floor(Number(c?.metadata?.byteSize ?? c?.fileSizeBytes ?? 0) || 0)),
      durationSec: Math.max(0, Number(c.sourceDuration || c.duration || 0) || 0),
      width: Number(c.mediaWidth) > 0 ? Math.floor(Number(c.mediaWidth)) : null,
      height: Number(c.mediaHeight) > 0 ? Math.floor(Number(c.mediaHeight)) : null,
      proxyStatus: portableUrl ? 'ready' : 'none',
      metadata: {
        ...(portableUrl ? { portableDataUrl: portableUrl } : {}),
        trackIndex: c.trackIndex,
      },
    });
  }

  // Also preserve assets/chunks referenced by Media Pool cards stored in project metadata
  const rawMediaCards = Array.isArray((proj.metadata as any)?.mediaCards)
    ? ((proj.metadata as any).mediaCards as Array<Record<string, any>>)
    : [];
  for (const card of rawMediaCards) {
    if (!card || typeof card !== 'object') continue;
    const cardKey = String(card.mediaStorageKey || (card.id ? `card_${card.id}` : '') || card.mediaUrl || '').trim();
    if (!cardKey) continue;
    if (seenKeys.has(cardKey)) continue;
    seenKeys.add(cardKey);
    const kind: DbProjectAssetRecord['assetKind'] =
      card.type === 'audio' ? 'audio' : card.type === 'image' ? 'image' : 'video';
    assetEntries.push({
      id: `asset_${proj.id}_${cardKey.replace(/[^a-zA-Z0-9_-]/g, '_').slice(-48)}`,
      assetKind: kind,
      name: String(card.name || cardKey).trim() || 'media',
      storageKey: cardKey,
      mimeType: kind === 'audio' ? 'audio/mpeg' : kind === 'image' ? 'image/png' : 'video/mp4',
      byteSize: Math.max(0, Math.floor(Number(card.fileSizeBytes ?? 0) || 0)),
      durationSec: Math.max(0, Number(card.duration || 0) || 0),
      width: Number(card.mediaWidth) > 0 ? Math.floor(Number(card.mediaWidth)) : null,
      height: Number(card.mediaHeight) > 0 ? Math.floor(Number(card.mediaHeight)) : null,
      proxyStatus: 'none',
      metadata: { mediaCardId: card.id || null },
    });
  }

  for (const entry of assetEntries) {
    await p.query(
      `
      INSERT INTO project_assets (
        id, project_id, asset_kind, name, storage_key, mime_type,
        byte_size, duration_sec, width, height, proxy_status, metadata, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, NOW())
      ON CONFLICT (project_id, storage_key) DO UPDATE SET
        name = EXCLUDED.name,
        mime_type = EXCLUDED.mime_type,
        byte_size = GREATEST(project_assets.byte_size, EXCLUDED.byte_size),
        duration_sec = EXCLUDED.duration_sec,
        width = COALESCE(EXCLUDED.width, project_assets.width),
        height = COALESCE(EXCLUDED.height, project_assets.height),
        proxy_status = CASE WHEN EXCLUDED.proxy_status = 'ready' THEN 'ready' ELSE project_assets.proxy_status END,
        metadata = project_assets.metadata || EXCLUDED.metadata,
        updated_at = NOW();
      `,
      [
        entry.id,
        proj.id,
        entry.assetKind,
        entry.name.slice(0, 255),
        entry.storageKey,
        entry.mimeType.slice(0, 128),
        entry.byteSize,
        entry.durationSec,
        entry.width,
        entry.height,
        entry.proxyStatus,
        JSON.stringify(entry.metadata),
      ]
    );
  }

  if (seenKeys.size > 0) {
    const keysArr = Array.from(seenKeys);
    await p.query(
      `DELETE FROM project_assets WHERE project_id = $1 AND NOT (storage_key = ANY($2::text[]))`,
      [proj.id, keysArr]
    );
    await p.query(
      `DELETE FROM project_asset_chunks WHERE project_id = $1 AND NOT (storage_key = ANY($2::text[])) AND created_at < NOW() - INTERVAL '10 minutes'`,
      [proj.id, keysArr]
    );
  } else {
    await p.query(`DELETE FROM project_assets WHERE project_id = $1`, [proj.id]);
    await p.query(
      `DELETE FROM project_asset_chunks WHERE project_id = $1 AND created_at < NOW() - INTERVAL '10 minutes'`,
      [proj.id]
    );
  }
}

export async function getProjectAssetsFromDb(projectId: string): Promise<DbProjectAssetRecord[]> {
  const p = await ensureDbReady();
  const res = await p.query(
    `
    SELECT
      id,
      project_id AS "projectId",
      asset_kind AS "assetKind",
      name,
      storage_key AS "storageKey",
      mime_type AS "mimeType",
      byte_size::float AS "byteSize",
      duration_sec::float AS "durationSec",
      width,
      height,
      proxy_status AS "proxyStatus",
      metadata,
      created_at AS "createdAt",
      updated_at AS "updatedAt"
    FROM project_assets
    WHERE project_id = $1
    ORDER BY created_at DESC;
  `,
    [projectId]
  );
  return res.rows.map((r) => ({
    id: String(r.id),
    projectId: String(r.projectId),
    assetKind: r.assetKind,
    name: String(r.name),
    storageKey: String(r.storageKey),
    mimeType: String(r.mimeType),
    byteSize: Number(r.byteSize || 0),
    durationSec: Number(r.durationSec || 0),
    width: r.width ? Number(r.width) : undefined,
    height: r.height ? Number(r.height) : undefined,
    proxyStatus: r.proxyStatus,
    metadata: typeof r.metadata === 'string' ? JSON.parse(r.metadata) : r.metadata || {},
    createdAt: new Date(r.createdAt).toISOString(),
    updatedAt: new Date(r.updatedAt).toISOString(),
  }));
}

export async function logProjectAuditInDb(entry: {
  projectId: string;
  actor?: string;
  action: string;
  entityType?: string;
  entityId?: string;
  severity?: 'info' | 'warn' | 'error';
  snapshotVersion?: number;
  details?: Record<string, any>;
}): Promise<void> {
  const p = await ensureDbReady();
  const id = `audit_${Date.now()}_${randomBytes(4).toString('hex')}`;
  await p.query(
    `
    INSERT INTO project_audit_logs (
      id, project_id, actor, action, entity_type, entity_id, severity, snapshot_version, details
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb);
  `,
    [
      id,
      entry.projectId,
      String(entry.actor || 'studio_user').slice(0, 128),
      String(entry.action || 'update').slice(0, 64),
      String(entry.entityType || 'timeline').slice(0, 64),
      entry.entityId ? String(entry.entityId).slice(0, 255) : null,
      entry.severity || 'info',
      entry.snapshotVersion ?? null,
      JSON.stringify(entry.details || {}),
    ]
  );
}

export async function getProjectAuditLogsFromDb(projectId: string, limit: number = 30): Promise<DbAuditLogRecord[]> {
  const p = await ensureDbReady();
  const res = await p.query(
    `
    SELECT
      id,
      project_id AS "projectId",
      actor,
      action,
      entity_type AS "entityType",
      entity_id AS "entityId",
      severity,
      snapshot_version AS "snapshotVersion",
      details,
      created_at AS "createdAt"
    FROM project_audit_logs
    WHERE project_id = $1
    ORDER BY created_at DESC
    LIMIT $2;
  `,
    [projectId, Math.max(1, Math.min(100, limit))]
  );
  return res.rows.map((r) => ({
    id: String(r.id),
    projectId: String(r.projectId),
    actor: String(r.actor),
    action: String(r.action),
    entityType: String(r.entityType),
    entityId: r.entityId ? String(r.entityId) : undefined,
    severity: r.severity,
    snapshotVersion: r.snapshotVersion ? Number(r.snapshotVersion) : undefined,
    details: typeof r.details === 'string' ? JSON.parse(r.details) : r.details || {},
    createdAt: new Date(r.createdAt).toISOString(),
  }));
}

/**
 * Upsert a User / Workspace profile record in Neon PostgreSQL so users are visible and manageable.
 */
export async function upsertWorkspaceUserInDb(input: {
  id: string;
  displayName?: string;
  email?: string;
  deviceLabel?: string;
  role?: string;
  metadata?: Record<string, any>;
}): Promise<DbWorkspaceUserRecord> {
  const p = await ensureDbReady();
  const cleanId = String(input.id || '').trim().slice(0, 255);
  if (!cleanId) {
    throw new Error('Workspace user id is required');
  }
  const hasDisplayName = typeof input.displayName === 'string' && input.displayName.trim().length > 0;
  const hasEmail = typeof input.email === 'string';
  const hasDevice = typeof input.deviceLabel === 'string' && input.deviceLabel.trim().length > 0;
  const hasRole = typeof input.role === 'string' && input.role.trim().length > 0;

  const res = await p.query(
    `
    INSERT INTO user_workspaces (
      id, display_name, email, device_label, role, metadata, last_seen_at
    ) VALUES (
      $1,
      COALESCE(NULLIF($2, ''), 'Studio User'),
      NULLIF($3, ''),
      NULLIF($4, ''),
      COALESCE(NULLIF($5, ''), 'creator'),
      $6::jsonb,
      NOW()
    )
    ON CONFLICT (id) DO UPDATE SET
      display_name = CASE WHEN $7 THEN COALESCE(NULLIF($2, ''), user_workspaces.display_name) ELSE user_workspaces.display_name END,
      email = CASE WHEN $8 THEN NULLIF($3, '') ELSE user_workspaces.email END,
      device_label = CASE WHEN $9 THEN COALESCE(NULLIF($4, ''), user_workspaces.device_label) ELSE user_workspaces.device_label END,
      role = CASE WHEN $10 THEN COALESCE(NULLIF($5, ''), user_workspaces.role) ELSE user_workspaces.role END,
      metadata = user_workspaces.metadata || EXCLUDED.metadata,
      last_seen_at = NOW()
    RETURNING
      id,
      display_name AS "displayName",
      email,
      device_label AS "deviceLabel",
      role,
      metadata,
      created_at AS "createdAt",
      last_seen_at AS "lastSeenAt";
  `,
    [
      cleanId,
      hasDisplayName ? input.displayName!.trim().slice(0, 255) : '',
      hasEmail ? String(input.email || '').trim().slice(0, 255) : '',
      hasDevice ? input.deviceLabel!.trim().slice(0, 255) : '',
      hasRole ? input.role!.trim().slice(0, 64) : '',
      JSON.stringify(input.metadata && typeof input.metadata === 'object' ? input.metadata : {}),
      hasDisplayName,
      hasEmail,
      hasDevice,
      hasRole,
    ]
  );

  const row = res.rows[0];
  if (cleanId.startsWith('acct_') && hasEmail && String(input.email || '').trim()) {
    await p
      .query(
        `DELETE FROM user_workspaces WHERE LOWER(email) = LOWER($1) AND id LIKE 'ws_%' AND id <> $2`,
        [String(input.email || '').trim(), cleanId]
      )
      .catch(() => {});
  }
  return {
    id: String(row.id),
    displayName: String(row.displayName || 'Studio User'),
    email: row.email ? String(row.email) : undefined,
    deviceLabel: row.deviceLabel ? String(row.deviceLabel) : undefined,
    role: String(row.role || 'creator'),
    metadata: typeof row.metadata === 'string' ? JSON.parse(row.metadata) : row.metadata || {},
    createdAt: new Date(row.createdAt).toISOString(),
    lastSeenAt: new Date(row.lastSeenAt).toISOString(),
  };
}

/**
 * List all registered Users / Workspaces with aggregated project & asset stats.
 */
export async function listWorkspaceUsersFromDb(): Promise<DbWorkspaceUserRecord[]> {
  const p = await ensureDbReady();
  const res = await p.query(`
    WITH project_stats AS (
      SELECT
        COALESCE(NULLIF(workspace_id, ''), NULLIF(metadata->>'workspaceId', ''), '__shared__') AS ws_id,
        COUNT(*)::int AS total_projects,
        COUNT(*) FILTER (WHERE is_deleted_in_trash = FALSE)::int AS active_projects,
        COALESCE(SUM(duration_sec), 0)::float AS total_duration_sec,
        MAX(updated_at) AS latest_project_at
      FROM projects
      GROUP BY 1
    ),
    all_ws_ids AS (
      SELECT id FROM user_workspaces
      UNION
      SELECT ws_id AS id FROM project_stats WHERE ws_id <> '__shared__'
    )
    SELECT
      w_all.id,
      COALESCE(uw.display_name, 'Studio User') AS "displayName",
      uw.email,
      uw.device_label AS "deviceLabel",
      COALESCE(uw.role, 'creator') AS role,
      COALESCE(uw.metadata, '{}'::jsonb) AS metadata,
      COALESCE(uw.created_at, ps.latest_project_at, NOW()) AS "createdAt",
      COALESCE(uw.last_seen_at, ps.latest_project_at, NOW()) AS "lastSeenAt",
      COALESCE(ps.total_projects, 0) AS "projectCount",
      COALESCE(ps.active_projects, 0) AS "activeProjectCount",
      COALESCE(ps.total_duration_sec, 0)::float AS "totalDurationSec"
    FROM all_ws_ids w_all
    LEFT JOIN user_workspaces uw ON uw.id = w_all.id
    LEFT JOIN project_stats ps ON ps.ws_id = w_all.id
    ORDER BY "lastSeenAt" DESC;
  `);

  const rawRows = res.rows.map((r) => ({
    id: String(r.id),
    displayName: String(r.displayName || 'Studio User'),
    email: r.email ? String(r.email) : undefined,
    deviceLabel: r.deviceLabel ? String(r.deviceLabel) : undefined,
    role: String(r.role || 'creator'),
    metadata: typeof r.metadata === 'string' ? JSON.parse(r.metadata) : r.metadata || {},
    createdAt: new Date(r.createdAt).toISOString(),
    lastSeenAt: new Date(r.lastSeenAt).toISOString(),
    projectCount: Number(r.projectCount || 0),
    activeProjectCount: Number(r.activeProjectCount || 0),
    totalDurationSec: Number(r.totalDurationSec || 0),
  }));

  // Collapse duplicate device records sharing the same normalized email
  const dedupedByEmail = new Map<string, DbWorkspaceUserRecord>();
  const unemailed: DbWorkspaceUserRecord[] = [];
  for (const row of rawRows) {
    const normEmail = (row.email || '').trim().toLowerCase();
    if (!normEmail) {
      unemailed.push(row);
      continue;
    }
    const existing = dedupedByEmail.get(normEmail);
    if (!existing) {
      dedupedByEmail.set(normEmail, { ...row });
    } else {
      existing.projectCount = (existing.projectCount || 0) + (row.projectCount || 0);
      existing.activeProjectCount = (existing.activeProjectCount || 0) + (row.activeProjectCount || 0);
      existing.totalDurationSec = (existing.totalDurationSec || 0) + (row.totalDurationSec || 0);
      if (row.id.startsWith('acct_') && !existing.id.startsWith('acct_')) {
        existing.id = row.id;
      }
      if (new Date(row.lastSeenAt).getTime() > new Date(existing.lastSeenAt).getTime()) {
        existing.lastSeenAt = row.lastSeenAt;
        existing.displayName = row.displayName || existing.displayName;
        existing.deviceLabel = row.deviceLabel || existing.deviceLabel;
      }
    }
  }
  return [...dedupedByEmail.values(), ...unemailed].sort(
    (a, b) => new Date(b.lastSeenAt).getTime() - new Date(a.lastSeenAt).getTime()
  );
}

export async function deleteWorkspaceUserInDb(workspaceId: string, purgeProjects: boolean = false): Promise<void> {
  const p = await ensureDbReady();
  const cleanId = String(workspaceId || '').trim();
  if (!cleanId) return;
  if (purgeProjects) {
    await p.query(
      `DELETE FROM projects WHERE COALESCE(NULLIF(workspace_id, ''), NULLIF(metadata->>'workspaceId', ''), '') = $1`,
      [cleanId]
    );
  }
  await p.query('DELETE FROM user_workspaces WHERE id = $1', [cleanId]);
}

/**
 * Full database admin overview (table row counts + users + projects + recent audit logs).
 */
export async function getDatabaseAdminOverviewFromDb(): Promise<DbAdminOverview> {
  const p = await ensureDbReady();
  const [countsRes, users, projectsRes, auditsRes] = await Promise.all([
    p.query(`
      SELECT
        (SELECT COUNT(*)::int FROM "user") AS users,
        (SELECT COUNT(*)::int FROM projects) AS projects,
        (SELECT COUNT(*)::int FROM projects WHERE is_deleted_in_trash = FALSE) AS active_projects,
        (SELECT COUNT(*)::int FROM projects WHERE is_deleted_in_trash = TRUE) AS trash_projects,
        (SELECT COUNT(*)::int FROM project_snapshots) AS snapshots,
        (SELECT COUNT(*)::int FROM project_assets) AS assets,
        (SELECT COUNT(*)::int FROM project_audit_logs) AS audit_logs,
        (SELECT COUNT(*)::int FROM app_settings) AS settings;
    `),
    listWorkspaceUsersFromDb(),
    p.query(`
      SELECT
        id,
        name,
        COALESCE(NULLIF(workspace_id, ''), NULLIF(metadata->>'workspaceId', '')) AS "workspaceId",
        aspect_ratio AS "aspectRatio",
        duration_sec::float AS "durationSec",
        jsonb_array_length(COALESCE(clips, '[]'::jsonb))::int AS "clipCount",
        is_deleted_in_trash AS "isDeletedInTrash",
        version,
        updated_at AS "updatedAt"
      FROM projects
      ORDER BY updated_at DESC
      LIMIT 100;
    `),
    p.query(`
      SELECT
        id,
        project_id AS "projectId",
        actor,
        action,
        entity_type AS "entityType",
        entity_id AS "entityId",
        severity,
        snapshot_version AS "snapshotVersion",
        details,
        created_at AS "createdAt"
      FROM project_audit_logs
      ORDER BY created_at DESC
      LIMIT 25;
    `),
  ]);

  const c = countsRes.rows[0] || {};
  return {
    counts: {
      users: Number(c.users || 0),
      projects: Number(c.projects || 0),
      activeProjects: Number(c.active_projects || 0),
      trashProjects: Number(c.trash_projects || 0),
      snapshots: Number(c.snapshots || 0),
      assets: Number(c.assets || 0),
      auditLogs: Number(c.audit_logs || 0),
      settings: Number(c.settings || 0),
    },
    users,
    projects: projectsRes.rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      workspaceId: r.workspaceId ? String(r.workspaceId) : undefined,
      aspectRatio: String(r.aspectRatio || '16:9'),
      durationSec: Number(r.durationSec || 0),
      clipCount: Number(r.clipCount || 0),
      isDeletedInTrash: Boolean(r.isDeletedInTrash),
      version: Number(r.version || 1),
      updatedAt: new Date(r.updatedAt).toISOString(),
    })),
    recentAuditLogs: auditsRes.rows.map((r) => ({
      id: String(r.id),
      projectId: String(r.projectId),
      actor: String(r.actor),
      action: String(r.action),
      entityType: String(r.entityType),
      entityId: r.entityId ? String(r.entityId) : undefined,
      severity: r.severity,
      snapshotVersion: r.snapshotVersion ? Number(r.snapshotVersion) : undefined,
      details: typeof r.details === 'string' ? JSON.parse(r.details) : r.details || {},
      createdAt: new Date(r.createdAt).toISOString(),
    })),
  };
}

export async function getUserAccountProvidersFromDb(userId: string): Promise<{
  hasPassword: boolean;
  providers: string[];
}> {
  const p = await ensureDbReady();
  const res = await p.query(
    `SELECT "providerId", password FROM "account" WHERE "userId" = $1`,
    [userId]
  );
  const providersSet = new Set<string>();
  let hasPassword = false;
  for (const row of res.rows) {
    const pid = String(row.providerId || '').trim();
    if (pid) providersSet.add(pid);
    if (pid === 'credential' && typeof row.password === 'string' && row.password.length > 0) {
      hasPassword = true;
    }
  }
  return {
    hasPassword,
    providers: Array.from(providersSet),
  };
}

export function normalizeAdminPermissions(raw: unknown): AdminPermissionKey[] {
  if (!Array.isArray(raw)) return [];
  const allowed = new Set<string>(ALL_ADMIN_PERMISSIONS);
  const out = new Set<AdminPermissionKey>();
  for (const item of raw) {
    const k = String(item || '').trim();
    if (allowed.has(k)) {
      out.add(k as AdminPermissionKey);
    }
  }
  return Array.from(out);
}

export function hasAdminPermission(
  access: AdminAccessContext | null | undefined,
  permission: AdminPermissionKey
): boolean {
  if (!access || !access.isAdmin) return false;
  if (access.isPrimaryAdmin || access.role === 'primary') return true;
  return access.permissions.includes(permission);
}

function resolveOtpHmacSecret(): string {
  const candidates = [process.env.BETTER_AUTH_SECRET, process.env.ADMIN_OTP_SECRET];
  for (const raw of candidates) {
    const clean = (raw || '').trim();
    if (clean) return clean;
  }
  return 'tdocut-admin-otp-fallback-key';
}

export function generate6DigitAdminOtp(): string {
  return String(randomInt(100000, 1000000));
}

export function hashAdminActionOtp(actionId: string, otp: string): string {
  return createHmac('sha256', resolveOtpHmacSecret())
    .update(`${actionId}:${String(otp || '').trim()}`)
    .digest('hex');
}

export function verifyAdminActionOtpHash(actionId: string, otp: string, storedHash: string): boolean {
  const cleanOtp = String(otp || '').trim();
  const cleanHash = String(storedHash || '').trim();
  if (!cleanOtp || !cleanHash || cleanOtp.length !== 6) return false;
  const candidate = hashAdminActionOtp(actionId, cleanOtp);
  const a = Buffer.from(candidate, 'utf8');
  const b = Buffer.from(cleanHash, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

const PRIMARY_OWNER_SETTING_KEY = 'tdocut_primary_owner';

export async function getPrimaryAdminIdentityFromDb(
  defaultOwnerEmail: string
): Promise<{ email: string; userId: string | null }> {
  const fallbackEmail = String(defaultOwnerEmail || '').trim().toLowerCase();
  const { configured } = resolveDatabaseConnectionInfo();
  if (!configured) {
    return { email: fallbackEmail, userId: null };
  }
  const p = await ensureDbReady();
  let ownerEmail = fallbackEmail;
  let ownerUserId: string | null = null;
  try {
    const settingRes = await p.query(
      `SELECT value FROM app_settings WHERE key = $1 LIMIT 1`,
      [PRIMARY_OWNER_SETTING_KEY]
    );
    const val = settingRes.rows[0]?.value;
    if (val && typeof val === 'object' && typeof val.email === 'string' && val.email.trim()) {
      ownerEmail = val.email.trim().toLowerCase();
      if (typeof val.userId === 'string' && val.userId.trim()) {
        ownerUserId = val.userId.trim();
      }
    }
  } catch {
    // fallback safely
  }
  if (!ownerUserId && ownerEmail) {
    const userRes = await p.query(
      `SELECT id FROM "user" WHERE LOWER(email) = $1 LIMIT 1`,
      [ownerEmail]
    );
    if (userRes.rows[0]?.id) {
      ownerUserId = String(userRes.rows[0].id);
    }
  }
  return { email: ownerEmail, userId: ownerUserId };
}

export async function resolveAdminAccessFromDb(
  userId: string,
  email: string | null | undefined,
  defaultOwnerEmail: string
): Promise<AdminAccessContext> {
  const cleanUid = String(userId || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const owner = await getPrimaryAdminIdentityFromDb(defaultOwnerEmail);
  const isPrimary =
    Boolean(owner.email && cleanEmail === owner.email) ||
    Boolean(owner.userId && cleanUid && cleanUid === owner.userId);

  if (isPrimary) {
    return {
      isAdmin: true,
      isPrimaryAdmin: true,
      role: 'primary',
      permissions: [...ALL_ADMIN_PERMISSIONS],
      ownerEmail: owner.email,
      ownerUserId: owner.userId || cleanUid || null,
    };
  }

  const { configured } = resolveDatabaseConnectionInfo();
  if (!configured || !cleanUid) {
    return {
      isAdmin: false,
      isPrimaryAdmin: false,
      role: null,
      permissions: [],
      ownerEmail: owner.email,
      ownerUserId: owner.userId,
    };
  }

  const p = await ensureDbReady();
  const roleRes = await p.query(
    `SELECT role, permissions FROM admin_roles WHERE user_id = $1 LIMIT 1`,
    [cleanUid]
  );
  if (roleRes.rows.length === 0) {
    return {
      isAdmin: false,
      isPrimaryAdmin: false,
      role: null,
      permissions: [],
      ownerEmail: owner.email,
      ownerUserId: owner.userId,
    };
  }
  const perms = normalizeAdminPermissions(roleRes.rows[0].permissions);
  if (perms.length === 0) {
    return {
      isAdmin: false,
      isPrimaryAdmin: false,
      role: null,
      permissions: [],
      ownerEmail: owner.email,
      ownerUserId: owner.userId,
    };
  }
  return {
    isAdmin: true,
    isPrimaryAdmin: false,
    role: 'co_admin',
    permissions: perms,
    ownerEmail: owner.email,
    ownerUserId: owner.userId,
  };
}

export async function listAdminRolesFromDb(defaultOwnerEmail: string): Promise<DbAdminRoleRow[]> {
  const p = await ensureDbReady();
  const owner = await getPrimaryAdminIdentityFromDb(defaultOwnerEmail);
  const [ownerUserRes, rolesRes] = await Promise.all([
    owner.email
      ? p.query(
          `SELECT id, name, email, image, "createdAt" FROM "user" WHERE LOWER(email) = $1 LIMIT 1`,
          [owner.email]
        )
      : Promise.resolve({ rows: [] as any[] }),
    p.query(
      `
      SELECT
        ar.user_id AS "userId",
        u.email,
        u.name,
        u.image,
        ar.role,
        ar.permissions,
        ar.appointed_by_user_id AS "appointedByUserId",
        ar.appointed_by_email AS "appointedByEmail",
        ar.verified_at AS "verifiedAt",
        ar.updated_at AS "updatedAt"
      FROM admin_roles ar
      INNER JOIN "user" u ON u.id = ar.user_id
      ORDER BY CASE WHEN ar.role = 'primary' THEN 0 ELSE 1 END, ar.verified_at DESC;
      `
    ),
  ]);

  const rows: DbAdminRoleRow[] = [];
  const seen = new Set<string>();
  const ownerRow = ownerUserRes.rows[0];
  if (ownerRow) {
    seen.add(String(ownerRow.id));
    rows.push({
      userId: String(ownerRow.id),
      email: String(ownerRow.email),
      name: String(ownerRow.name || 'Primary Admin'),
      image: ownerRow.image ? String(ownerRow.image) : null,
      role: 'primary',
      permissions: [...ALL_ADMIN_PERMISSIONS],
      appointedByUserId: null,
      appointedByEmail: null,
      verifiedAt: new Date(ownerRow.createdAt || Date.now()).toISOString(),
      updatedAt: new Date().toISOString(),
    });
  }

  for (const r of rolesRes.rows) {
    const uid = String(r.userId);
    const emailLower = String(r.email || '').trim().toLowerCase();
    if (seen.has(uid) || (owner.email && emailLower === owner.email)) continue;
    seen.add(uid);
    rows.push({
      userId: uid,
      email: String(r.email),
      name: String(r.name || 'Co-Admin'),
      image: r.image ? String(r.image) : null,
      role: 'co_admin',
      permissions: normalizeAdminPermissions(r.permissions),
      appointedByUserId: r.appointedByUserId ? String(r.appointedByUserId) : null,
      appointedByEmail: r.appointedByEmail ? String(r.appointedByEmail) : null,
      verifiedAt: new Date(r.verifiedAt).toISOString(),
      updatedAt: new Date(r.updatedAt).toISOString(),
    });
  }
  return rows;
}

function mapPendingAdminRow(r: any): DbPendingAdminAction {
  return {
    id: String(r.id),
    actionType: r.actionType === 'primary_transfer' ? 'primary_transfer' : 'co_admin_invite',
    status: r.status === 'completed' ? 'completed' : r.status === 'cancelled' ? 'cancelled' : 'pending',
    fromUserId: String(r.fromUserId || ''),
    fromEmail: String(r.fromEmail || ''),
    targetUserId: String(r.targetUserId || ''),
    targetEmail: String(r.targetEmail || ''),
    targetName: r.targetName ? String(r.targetName) : null,
    permissions: normalizeAdminPermissions(r.permissions),
    keepOldAsCoAdmin: Boolean(r.keepOldAsCoAdmin),
    sourceConfirmed: Boolean(r.sourceConfirmed),
    targetConfirmed: Boolean(r.targetConfirmed),
    expiresAt: new Date(r.expiresAt).toISOString(),
    createdAt: new Date(r.createdAt).toISOString(),
  };
}

export async function listPendingAdminActionsFromDb(): Promise<DbPendingAdminAction[]> {
  const p = await ensureDbReady();
  const res = await p.query(
    `
    SELECT
      apa.id,
      apa.action_type AS "actionType",
      apa.status,
      apa.from_user_id AS "fromUserId",
      apa.from_email AS "fromEmail",
      apa.target_user_id AS "targetUserId",
      apa.target_email AS "targetEmail",
      u.name AS "targetName",
      apa.permissions,
      apa.keep_old_as_co_admin AS "keepOldAsCoAdmin",
      apa.source_confirmed AS "sourceConfirmed",
      apa.target_confirmed AS "targetConfirmed",
      apa.expires_at AS "expiresAt",
      apa.created_at AS "createdAt"
    FROM admin_pending_actions apa
    LEFT JOIN "user" u ON u.id = apa.target_user_id
    WHERE apa.status = 'pending' AND apa.expires_at > NOW()
    ORDER BY apa.created_at DESC
    LIMIT 50;
    `
  );
  return res.rows.map(mapPendingAdminRow);
}

export async function getPendingAdminActionsForUserEmailFromDb(
  email: string
): Promise<DbPendingAdminAction[]> {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail) return [];
  const { configured } = resolveDatabaseConnectionInfo();
  if (!configured) return [];
  const p = await ensureDbReady();
  const res = await p.query(
    `
    SELECT
      apa.id,
      apa.action_type AS "actionType",
      apa.status,
      apa.from_user_id AS "fromUserId",
      apa.from_email AS "fromEmail",
      apa.target_user_id AS "targetUserId",
      apa.target_email AS "targetEmail",
      u.name AS "targetName",
      apa.permissions,
      apa.keep_old_as_co_admin AS "keepOldAsCoAdmin",
      apa.source_confirmed AS "sourceConfirmed",
      apa.target_confirmed AS "targetConfirmed",
      apa.expires_at AS "expiresAt",
      apa.created_at AS "createdAt"
    FROM admin_pending_actions apa
    LEFT JOIN "user" u ON u.id = apa.target_user_id
    WHERE apa.status = 'pending'
      AND apa.expires_at > NOW()
      AND (LOWER(apa.target_email) = $1 OR LOWER(apa.from_email) = $1)
    ORDER BY apa.created_at DESC;
    `,
    [cleanEmail]
  );
  return res.rows.map(mapPendingAdminRow);
}

export async function getAdminDashboardFromDb(defaultOwnerEmail: string = ''): Promise<DbFullAdminDashboard> {
  const p = await ensureDbReady();
  const owner = await getPrimaryAdminIdentityFromDb(defaultOwnerEmail);

  // Scan project_asset_chunks once per dashboard refresh instead of 3 redundant blob-table scans
  const [chunksRes, usersCoreRes, projectsAllRes, snapAndSessRes, auditsRes, adminRoles, pendingActions] =
    await Promise.all([
      p.query(`
        SELECT
          project_id,
          COALESCE(SUM(octet_length(chunk_data)), 0)::float AS chunk_bytes
        FROM project_asset_chunks
        GROUP BY project_id;
      `),
      p.query(`
        WITH acct_agg AS (
          SELECT
            "userId",
            ARRAY_AGG(DISTINCT "providerId") FILTER (WHERE "providerId" IS NOT NULL) AS providers,
            BOOL_OR("providerId" = 'credential' AND password IS NOT NULL AND password <> '') AS has_password
          FROM "account"
          GROUP BY "userId"
        ),
        sess_agg AS (
          SELECT
            "userId",
            COUNT(*) FILTER (WHERE "expiresAt" > NOW())::int AS active_sessions,
            MAX(COALESCE("updatedAt", "createdAt")) AS last_active_at
          FROM "session"
          GROUP BY "userId"
        )
        SELECT
          u.id,
          u.name,
          u.email,
          u."emailVerified" AS "emailVerified",
          u.image,
          u."createdAt" AS "createdAt",
          u."updatedAt" AS "updatedAt",
          COALESCE(a.providers, ARRAY[]::text[]) AS providers,
          COALESCE(a.has_password, FALSE) AS "hasPassword",
          COALESCE(sa.active_sessions, 0)::int AS "sessionCount",
          sa.last_active_at AS "lastSessionAt"
        FROM "user" u
        LEFT JOIN acct_agg a ON a."userId" = u.id
        LEFT JOIN sess_agg sa ON sa."userId" = u.id
        ORDER BY u."createdAt" DESC;
      `),
      p.query(`
        SELECT
          pr.id,
          pr.name,
          COALESCE(NULLIF(pr.user_id, ''), NULLIF(pr.metadata->>'userId', '')) AS "ownerId",
          pr.aspect_ratio AS "aspectRatio",
          pr.duration_sec::float AS "durationSec",
          jsonb_array_length(COALESCE(pr.clips, '[]'::jsonb))::int AS "clipCount",
          octet_length(COALESCE(pr.clips::text, '[]'))::float AS "clipsJsonBytes",
          (octet_length(COALESCE(pr.clips::text, '[]')) + octet_length(COALESCE(pr.metadata::text, '{}')))::float AS "projectJsonBytes",
          COALESCE(pr.is_deleted_in_trash, FALSE) AS "isDeletedInTrash",
          COALESCE(pr.version, 1)::int AS version,
          pr.updated_at AS "updatedAt"
        FROM projects pr
        ORDER BY pr.updated_at DESC;
      `),
      p.query(`
        SELECT
          (SELECT COUNT(*)::int FROM "session" WHERE "expiresAt" > NOW()) AS active_sessions,
          (SELECT COALESCE(SUM(octet_length(COALESCE(clips::text, '[]'))), 0)::float FROM project_snapshots) AS snapshot_bytes;
      `),
      p.query(`
        SELECT
          id,
          project_id AS "projectId",
          actor,
          action,
          entity_type AS "entityType",
          entity_id AS "entityId",
          severity,
          snapshot_version AS "snapshotVersion",
          details,
          created_at AS "createdAt"
        FROM project_audit_logs
        ORDER BY created_at DESC
        LIMIT 30;
      `),
      listAdminRolesFromDb(defaultOwnerEmail),
      listPendingAdminActionsFromDb(),
    ]);

  const chunkBytesByProject = new Map<string, number>();
  let chunkBytes = 0;
  for (const row of chunksRes.rows) {
    const pid = String(row.project_id || '');
    const cb = Number(row.chunk_bytes || 0);
    if (pid) chunkBytesByProject.set(pid, cb);
    chunkBytes += cb;
  }

  const userMetaById = new Map<string, { name: string; email: string }>();
  for (const u of usersCoreRes.rows) {
    userMetaById.set(String(u.id), {
      name: String(u.name || 'Creator'),
      email: String(u.email || ''),
    });
  }

  const perUserAgg = new Map<
    string,
    { projectCount: number; trashCount: number; storageBytes: number; latestProjectAtMs: number }
  >();
  let totalProjects = 0;
  let trashProjects = 0;
  let orphanProjects = 0;
  let projectJsonBytes = 0;
  const projects: DbAdminProjectRow[] = [];

  for (const r of projectsAllRes.rows) {
    const pid = String(r.id);
    const ownerId = r.ownerId ? String(r.ownerId) : null;
    const isDeletedInTrash = Boolean(r.isDeletedInTrash);
    const pJsonBytes = Number(r.projectJsonBytes || 0);
    const clipsJsonBytes = Number(r.clipsJsonBytes || 0);
    const pChunkBytes = chunkBytesByProject.get(pid) || 0;
    const updatedAtIso = new Date(r.updatedAt).toISOString();
    const updatedAtMs = new Date(r.updatedAt).getTime();

    projectJsonBytes += pJsonBytes;
    const ownerInfo = ownerId ? userMetaById.get(ownerId) : undefined;
    if (isDeletedInTrash) {
      trashProjects += 1;
    } else if (ownerInfo) {
      totalProjects += 1;
    } else {
      orphanProjects += 1;
    }

    if (ownerId) {
      const agg = perUserAgg.get(ownerId) || {
        projectCount: 0,
        trashCount: 0,
        storageBytes: 0,
        latestProjectAtMs: 0,
      };
      if (isDeletedInTrash) agg.trashCount += 1;
      else agg.projectCount += 1;
      agg.storageBytes += pChunkBytes + clipsJsonBytes;
      if (Number.isFinite(updatedAtMs) && updatedAtMs > agg.latestProjectAtMs) {
        agg.latestProjectAtMs = updatedAtMs;
      }
      perUserAgg.set(ownerId, agg);
    }

    if (projects.length < 200) {
      projects.push({
        id: pid,
        name: String(r.name || 'Untitled'),
        ownerId,
        ownerName: ownerInfo ? ownerInfo.name : null,
        ownerEmail: ownerInfo ? ownerInfo.email : null,
        aspectRatio: String(r.aspectRatio || '16:9'),
        durationSec: Number(r.durationSec || 0),
        clipCount: Number(r.clipCount || 0),
        chunkBytes: pChunkBytes,
        isDeletedInTrash,
        version: Number(r.version || 1),
        updatedAt: updatedAtIso,
      });
    }
  }

  const roleByUserId = new Map(adminRoles.map((r) => [r.userId, r]));

  const users: DbAdminUserRow[] = usersCoreRes.rows.map((r) => {
    const uid = String(r.id);
    const emailStr = String(r.email || '');
    const uAgg = perUserAgg.get(uid);
    const matchedRole =
      roleByUserId.get(uid) ||
      (owner.email && emailStr.trim().toLowerCase() === owner.email
        ? { role: 'primary' as AdminRoleKind, permissions: [...ALL_ADMIN_PERMISSIONS] }
        : undefined);
    const candidatesMs = [
      r.lastSessionAt ? new Date(r.lastSessionAt).getTime() : 0,
      uAgg?.latestProjectAtMs || 0,
      r.updatedAt ? new Date(r.updatedAt).getTime() : 0,
    ].filter((n) => Number.isFinite(n) && n > 0);
    const lastActiveMs = candidatesMs.length > 0 ? Math.max(...candidatesMs) : 0;

    return {
      id: uid,
      name: String(r.name || 'Creator'),
      email: emailStr,
      emailVerified: Boolean(r.emailVerified),
      image: r.image ? String(r.image) : null,
      providers: Array.isArray(r.providers) ? r.providers.map((x: unknown) => String(x)) : [],
      hasPassword: Boolean(r.hasPassword),
      projectCount: uAgg?.projectCount || 0,
      trashCount: uAgg?.trashCount || 0,
      sessionCount: Number(r.sessionCount || 0),
      storageBytes: uAgg?.storageBytes || 0,
      lastActiveAt: lastActiveMs > 0 ? new Date(lastActiveMs).toISOString() : null,
      createdAt: new Date(r.createdAt).toISOString(),
      adminRole: matchedRole ? matchedRole.role : null,
      adminPermissions: matchedRole ? matchedRole.permissions : [],
    };
  });

  const recentAuditLogs: DbAuditLogRecord[] = auditsRes.rows.map((r) => ({
    id: String(r.id),
    projectId: String(r.projectId),
    actor: String(r.actor || 'studio'),
    action: String(r.action),
    entityType: String(r.entityType || 'project'),
    entityId: r.entityId ? String(r.entityId) : undefined,
    severity: r.severity === 'warn' || r.severity === 'error' ? r.severity : 'info',
    snapshotVersion: r.snapshotVersion ? Number(r.snapshotVersion) : undefined,
    details: typeof r.details === 'string' ? JSON.parse(r.details) : r.details || {},
    createdAt: new Date(r.createdAt).toISOString(),
  }));

  const googleUsers = users.filter((u) => u.providers.includes('google')).length;
  const emailUsers = users.filter((u) => !u.providers.includes('google') || u.hasPassword).length;
  const verifiedUsers = users.filter((u) => u.emailVerified).length;
  const rawProjects = projectsAllRes.rows.length;
  const st = snapAndSessRes.rows[0] || {};
  const activeSessions = Number(st.active_sessions || 0);
  const snapshotBytes = Number(st.snapshot_bytes || 0);

  return {
    stats: {
      totalUsers: users.length,
      googleUsers,
      emailUsers,
      verifiedUsers,
      totalProjects,
      trashProjects,
      orphanProjects,
      rawProjects,
      activeSessions,
      chunkBytes,
      projectJsonBytes,
      snapshotBytes,
      totalDbBytes: chunkBytes + projectJsonBytes + snapshotBytes,
    },
    users,
    projects,
    recentAuditLogs,
    primaryOwnerEmail: owner.email,
    primaryOwnerUserId: owner.userId,
    adminRoles,
    pendingActions,
  };
}

async function assertTargetNotProtectedPrimary(
  targetUserId: string,
  defaultOwnerEmail: string,
  actorUserId?: string
): Promise<{ targetEmail: string; isPrimary: boolean }> {
  const p = await ensureDbReady();
  const owner = await getPrimaryAdminIdentityFromDb(defaultOwnerEmail);
  const res = await p.query(`SELECT id, email FROM "user" WHERE id = $1 LIMIT 1`, [targetUserId]);
  if (res.rows.length === 0) {
    throw new Error('Không tìm thấy tài khoản người dùng.');
  }
  const targetEmail = String(res.rows[0].email || '').trim().toLowerCase();
  const isPrimary =
    (owner.userId && targetUserId === owner.userId) ||
    Boolean(owner.email && targetEmail === owner.email);
  if (isPrimary && (!actorUserId || actorUserId !== targetUserId)) {
    throw new Error('Forbidden: Không thể tác động lên tài khoản Quản trị viên chính.');
  }
  return { targetEmail, isPrimary };
}

async function assertActorOutranksTargetCoAdmin(
  targetUserId: string,
  options?: { actorIsPrimary?: boolean; actorPermissions?: AdminPermissionKey[] }
): Promise<void> {
  if (!options || options.actorIsPrimary !== false) return;
  const p = await ensureDbReady();
  const roleRes = await p.query(
    `SELECT role, permissions FROM admin_roles WHERE user_id = $1 LIMIT 1`,
    [targetUserId]
  );
  if (roleRes.rows.length === 0) return;
  if (String(roleRes.rows[0].role) === 'primary') {
    throw new Error('Forbidden: Không thể tác động lên tài khoản Quản trị viên chính.');
  }
  const actorPerms = Array.isArray(options.actorPermissions) ? options.actorPermissions : [];
  const targetPerms = normalizeAdminPermissions(roleRes.rows[0].permissions);
  if (targetPerms.some((perm) => !actorPerms.includes(perm))) {
    throw new Error('Forbidden: Không thể tác động lên Quản trị viên phụ có quyền cao hơn bạn.');
  }
}

export async function adminToggleVerifyUserInDb(
  targetUserId: string,
  verified: boolean,
  options?: {
    defaultOwnerEmail?: string;
    actorIsPrimary?: boolean;
    actorPermissions?: AdminPermissionKey[];
  }
): Promise<{ updated: boolean; emailVerified: boolean }> {
  const p = await ensureDbReady();
  const cleanUid = String(targetUserId || '').trim();
  if (!cleanUid) throw new Error('Missing user id');
  if (options?.defaultOwnerEmail && !options.actorIsPrimary) {
    await assertTargetNotProtectedPrimary(cleanUid, options.defaultOwnerEmail);
  }
  await assertActorOutranksTargetCoAdmin(cleanUid, options);
  const res = await p.query(
    `UPDATE "user" SET "emailVerified" = $2, "updatedAt" = NOW() WHERE id = $1 RETURNING "emailVerified"`,
    [cleanUid, Boolean(verified)]
  );
  if (res.rows.length === 0) return { updated: false, emailVerified: false };
  return { updated: true, emailVerified: Boolean(res.rows[0].emailVerified) };
}

export async function adminRevokeUserSessionsInDb(
  targetUserId: string,
  options?: {
    defaultOwnerEmail?: string;
    actorIsPrimary?: boolean;
    actorPermissions?: AdminPermissionKey[];
  }
): Promise<{ revokedCount: number }> {
  const p = await ensureDbReady();
  const cleanUid = String(targetUserId || '').trim();
  if (!cleanUid) throw new Error('Missing user id');
  if (options?.defaultOwnerEmail && !options.actorIsPrimary) {
    await assertTargetNotProtectedPrimary(cleanUid, options.defaultOwnerEmail);
  }
  await assertActorOutranksTargetCoAdmin(cleanUid, options);
  const res = await p.query(`DELETE FROM "session" WHERE "userId" = $1`, [cleanUid]);
  return { revokedCount: res.rowCount ?? 0 };
}

export async function adminDeleteProjectInDb(
  projectId: string
): Promise<{ deleted: boolean }> {
  const p = await ensureDbReady();
  const cleanId = String(projectId || '').trim();
  if (!cleanId) throw new Error('Missing project id');
  const res = await p.query(`DELETE FROM projects WHERE id = $1 RETURNING id`, [cleanId]);
  return { deleted: (res.rowCount ?? res.rows.length) > 0 };
}

export async function purgeAdminStaleProjectsInDb(): Promise<{ deletedCount: number }> {
  const p = await ensureDbReady();
  const res = await p.query(
    `
    DELETE FROM projects
    WHERE COALESCE(projects.is_deleted_in_trash, FALSE) = TRUE
       OR NOT EXISTS (
         SELECT 1 FROM "user" u
         WHERE u.id = COALESCE(NULLIF(projects.user_id, ''), NULLIF(projects.metadata->>'userId', ''))
       )
    RETURNING id;
    `
  );
  return { deletedCount: res.rowCount ?? res.rows.length };
}

export async function adminResetUserPasswordInDb(
  targetUserId: string,
  hashedPassword: string,
  options?: {
    defaultOwnerEmail?: string;
    actorIsPrimary?: boolean;
    actorPermissions?: AdminPermissionKey[];
    preserveSessionToken?: string;
  }
): Promise<{ updated: boolean }> {
  const p = await ensureDbReady();
  const cleanUid = String(targetUserId || '').trim();
  if (!cleanUid) throw new Error('Missing user id');

  const owner = options?.defaultOwnerEmail
    ? await getPrimaryAdminIdentityFromDb(options.defaultOwnerEmail)
    : null;
  const userCheck = await p.query(`SELECT id, email FROM "user" WHERE id = $1`, [cleanUid]);
  if (userCheck.rows.length === 0) {
    return { updated: false };
  }
  if (owner && !options?.actorIsPrimary) {
    const emailLower = String(userCheck.rows[0].email || '').trim().toLowerCase();
    if ((owner.userId && cleanUid === owner.userId) || (owner.email && emailLower === owner.email)) {
      throw new Error('Forbidden: Co-Admin không có quyền đổi mật khẩu tài khoản Quản trị viên chính.');
    }
  }
  await assertActorOutranksTargetCoAdmin(cleanUid, options);

  const credCheck = await p.query(
    `SELECT id FROM "account" WHERE "userId" = $1 AND "providerId" = 'credential' LIMIT 1`,
    [cleanUid]
  );

  if (credCheck.rows.length > 0) {
    await p.query(
      `UPDATE "account" SET password = $1, "updatedAt" = NOW() WHERE id = $2`,
      [hashedPassword, credCheck.rows[0].id]
    );
  } else {
    const newAcctId = `cred_${Date.now().toString(36)}_${randomBytes(6).toString('hex')}`;
    await p.query(
      `INSERT INTO "account" (id, "accountId", "providerId", "userId", password, "createdAt", "updatedAt")
       VALUES ($1, $2, 'credential', $2, $3, NOW(), NOW())`,
      [newAcctId, cleanUid, hashedPassword]
    );
  }

  const keepToken = String(options?.preserveSessionToken || '').trim();
  if (keepToken) {
    await p.query(`DELETE FROM "session" WHERE "userId" = $1 AND token <> $2`, [cleanUid, keepToken]);
  } else {
    await p.query(`DELETE FROM "session" WHERE "userId" = $1`, [cleanUid]);
  }
  return { updated: true };
}

export async function adminDeleteUserInDb(
  targetUserId: string,
  options?: {
    defaultOwnerEmail?: string;
    actorIsPrimary?: boolean;
    actorPermissions?: AdminPermissionKey[];
  }
): Promise<{ deleted: boolean }> {
  const p = await ensureDbReady();
  const cleanUid = String(targetUserId || '').trim();
  if (!cleanUid) throw new Error('Missing user id');

  const userRes = await p.query(`SELECT id, email FROM "user" WHERE id = $1`, [cleanUid]);
  if (userRes.rows.length === 0) {
    return { deleted: false };
  }
  const targetEmail = String(userRes.rows[0].email || '').trim().toLowerCase();
  if (options?.defaultOwnerEmail) {
    const owner = await getPrimaryAdminIdentityFromDb(options.defaultOwnerEmail);
    if ((owner.userId && cleanUid === owner.userId) || (owner.email && targetEmail === owner.email)) {
      throw new Error('Forbidden: Tuyệt đối không thể xóa tài khoản Quản trị viên chính.');
    }
  }
  await assertActorOutranksTargetCoAdmin(cleanUid, options);

  const client = await p.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `DELETE FROM projects WHERE COALESCE(NULLIF(user_id, ''), NULLIF(metadata->>'userId', '')) = $1`,
      [cleanUid]
    );
    await client.query(`DELETE FROM app_settings WHERE user_id = $1 OR key LIKE $2 ESCAPE '\\'`, [
      cleanUid,
      `${escapeSqlLikePattern(`u:${normalizeScopedUserPrefix(cleanUid)}:`)}%`,
    ]);
    if (targetEmail) {
      await client.query(`DELETE FROM user_workspaces WHERE LOWER(email) = $1`, [targetEmail]);
      await client.query(
        `DELETE FROM "verification"
         WHERE LOWER(identifier) = $1
            OR LOWER(identifier) = 'email-verification-otp-' || $1
            OR LOWER(identifier) = 'forget-password-otp-' || $1
            OR LOWER(identifier) = 'sign-in-otp-' || $1`,
        [targetEmail]
      );
    }
    await client.query(`DELETE FROM "user" WHERE id = $1`, [cleanUid]);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
  return { deleted: true };
}

export async function createCoAdminInviteInDb(params: {
  fromUserId: string;
  fromEmail: string;
  actorPermissions: AdminPermissionKey[];
  actorIsPrimary: boolean;
  targetEmail: string;
  requestedPermissions: AdminPermissionKey[];
  defaultOwnerEmail: string;
}): Promise<{ action: DbPendingAdminAction; otp: string; targetName: string }> {
  const p = await ensureDbReady();
  const cleanTargetEmail = String(params.targetEmail || '').trim().toLowerCase();
  const cleanFromEmail = String(params.fromEmail || '').trim().toLowerCase();
  if (!cleanTargetEmail) throw new Error('Vui lòng nhập email tài khoản cần bổ nhiệm.');

  const owner = await getPrimaryAdminIdentityFromDb(params.defaultOwnerEmail);
  if (owner.email && cleanTargetEmail === owner.email) {
    throw new Error('Tài khoản này đã là Quản trị viên chính.');
  }

  const targetRes = await p.query(
    `SELECT id, name, email FROM "user" WHERE LOWER(email) = $1 LIMIT 1`,
    [cleanTargetEmail]
  );
  if (targetRes.rows.length === 0) {
    throw new Error(`Không tìm thấy tài khoản "${cleanTargetEmail}" trong hệ thống TDOCUT. Người được bổ nhiệm cần đăng ký tài khoản trước.`);
  }
  const targetUser = targetRes.rows[0];
  const targetUserId = String(targetUser.id);
  const targetName = String(targetUser.name || cleanTargetEmail);

  const rawRequested = normalizeAdminPermissions(params.requestedPermissions);
  // Co-Admin appointer can only delegate permissions they themselves hold
  const grantedPermissions = params.actorIsPrimary
    ? rawRequested
    : rawRequested.filter((perm) => params.actorPermissions.includes(perm));

  if (grantedPermissions.length === 0) {
    throw new Error('Vui lòng chọn ít nhất 1 quyền hợp lệ mà bạn được phép ủy quyền.');
  }

  const actionId = `adm_inv_${Date.now().toString(36)}_${randomBytes(5).toString('hex')}`;
  const otp = generate6DigitAdminOtp();
  const otpHash = hashAdminActionOtp(actionId, otp);

  const client = await p.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `UPDATE admin_pending_actions
       SET status = 'cancelled', updated_at = NOW()
       WHERE action_type = 'co_admin_invite'
         AND status = 'pending'
         AND LOWER(target_email) = $1`,
      [cleanTargetEmail]
    );
    const ins = await client.query(
      `INSERT INTO admin_pending_actions (
         id, action_type, status, from_user_id, from_email, target_user_id, target_email,
         permissions, keep_old_as_co_admin, source_otp_hash, target_otp_hash,
         source_confirmed, target_confirmed, expires_at, created_at, updated_at
       ) VALUES (
         $1, 'co_admin_invite', 'pending', $2, $3, $4, $5,
         $6::jsonb, TRUE, NULL, $7,
         TRUE, FALSE, NOW() + INTERVAL '24 hours', NOW(), NOW()
       )
       RETURNING
         id, action_type AS "actionType", status, from_user_id AS "fromUserId", from_email AS "fromEmail",
         target_user_id AS "targetUserId", target_email AS "targetEmail", permissions,
         keep_old_as_co_admin AS "keepOldAsCoAdmin", source_confirmed AS "sourceConfirmed",
         target_confirmed AS "targetConfirmed", expires_at AS "expiresAt", created_at AS "createdAt"`,
      [
        actionId,
        params.fromUserId,
        cleanFromEmail,
        targetUserId,
        cleanTargetEmail,
        JSON.stringify(grantedPermissions),
        otpHash,
      ]
    );
    await client.query('COMMIT');
    return {
      action: mapPendingAdminRow({ ...ins.rows[0], targetName }),
      otp,
      targetName,
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function verifyCoAdminOtpInDb(params: {
  actionId?: string;
  targetEmail?: string;
  otp: string;
  actorUserId: string;
  actorEmail: string;
  actorIsPrimary: boolean;
  defaultOwnerEmail: string;
}): Promise<{ activated: boolean; role: DbAdminRoleRow }> {
  const p = await ensureDbReady();
  const cleanOtp = String(params.otp || '').trim();
  const cleanActionId = String(params.actionId || '').trim();
  const cleanActorEmail = String(params.actorEmail || '').trim().toLowerCase();
  const cleanTargetEmail = String(params.targetEmail || cleanActorEmail).trim().toLowerCase();

  if (!/^\d{6}$/.test(cleanOtp)) {
    throw new Error('Mã OTP xác thực phải gồm đúng 6 chữ số.');
  }

  const client = await p.connect();
  try {
    await client.query('BEGIN');
    const lockedRes = cleanActionId
      ? await client.query(
          `SELECT * FROM admin_pending_actions WHERE id = $1 AND action_type = 'co_admin_invite' FOR UPDATE`,
          [cleanActionId]
        )
      : await client.query(
          `SELECT * FROM admin_pending_actions
           WHERE action_type = 'co_admin_invite' AND status = 'pending' AND LOWER(target_email) = $1
           ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
          [cleanTargetEmail]
        );

    if (lockedRes.rows.length === 0) {
      throw new Error('Không tìm thấy lời mời bổ nhiệm Admin đang chờ xác thực.');
    }
    const row = lockedRes.rows[0];
    if (row.status !== 'pending') {
      throw new Error('Lời mời bổ nhiệm này đã được xử lý hoặc đã bị hủy.');
    }
    if (new Date(row.expires_at).getTime() <= Date.now()) {
      throw new Error('Mã OTP bổ nhiệm đã hết hạn. Vui lòng yêu cầu gửi lại mã mới.');
    }

    const isTargetCaller = cleanActorEmail === String(row.target_email || '').trim().toLowerCase();
    const isInviterCaller =
      params.actorUserId === String(row.from_user_id) ||
      params.actorIsPrimary;
    if (!isTargetCaller && !isInviterCaller) {
      throw new Error('Forbidden: Bạn không thuộc đối tượng của lời mời bổ nhiệm này.');
    }

    if (!verifyAdminActionOtpHash(String(row.id), cleanOtp, String(row.target_otp_hash || ''))) {
      throw new Error('Mã OTP 6 chữ số không chính xác. Vui lòng kiểm tra lại hộp thư email của tài khoản được bổ nhiệm.');
    }

    const permissions = normalizeAdminPermissions(row.permissions);
    const updRes = await client.query(
      `UPDATE admin_pending_actions
       SET status = 'completed', target_confirmed = TRUE, updated_at = NOW()
       WHERE id = $1 AND status = 'pending'`,
      [row.id]
    );
    if (updRes.rowCount !== 1) {
      throw new Error('Lời mời bổ nhiệm này đã được xử lý hoặc đã bị hủy.');
    }
    await client.query(
      `INSERT INTO admin_roles (
         user_id, role, permissions, appointed_by_user_id, appointed_by_email, verified_at, created_at, updated_at
       ) VALUES ($1, 'co_admin', $2::jsonb, $3, $4, NOW(), NOW(), NOW())
       ON CONFLICT (user_id) DO UPDATE SET
         role = CASE WHEN admin_roles.role = 'primary' THEN 'primary' ELSE 'co_admin' END,
         permissions = EXCLUDED.permissions,
         appointed_by_user_id = EXCLUDED.appointed_by_user_id,
         appointed_by_email = EXCLUDED.appointed_by_email,
         verified_at = NOW(),
         updated_at = NOW()`,
      [row.target_user_id, JSON.stringify(permissions), row.from_user_id, row.from_email]
    );
    await client.query('COMMIT');
    const roles = await listAdminRolesFromDb(params.defaultOwnerEmail);
    const found = roles.find((r) => r.userId === String(row.target_user_id));
    return {
      activated: true,
      role: found || {
        userId: String(row.target_user_id),
        email: String(row.target_email),
        name: String(row.target_email),
        image: null,
        role: 'co_admin',
        permissions,
        appointedByUserId: String(row.from_user_id),
        appointedByEmail: String(row.from_email),
        verifiedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function updateCoAdminPermissionsInDb(params: {
  actorUserId: string;
  actorIsPrimary: boolean;
  actorPermissions: AdminPermissionKey[];
  targetUserId: string;
  nextPermissions: AdminPermissionKey[];
  defaultOwnerEmail: string;
}): Promise<{ updated: boolean; permissions: AdminPermissionKey[] }> {
  const p = await ensureDbReady();
  const cleanTargetId = String(params.targetUserId || '').trim();
  if (!cleanTargetId) throw new Error('Missing targetUserId');

  const owner = await getPrimaryAdminIdentityFromDb(params.defaultOwnerEmail);
  if (owner.userId && cleanTargetId === owner.userId) {
    throw new Error('Forbidden: Không thể chỉnh sửa hoặc thu hẹp quyền của Quản trị viên chính.');
  }

  const targetRes = await p.query(
    `SELECT u.id, u.email, ar.role, ar.permissions FROM "user" u
     LEFT JOIN admin_roles ar ON ar.user_id = u.id
     WHERE u.id = $1 LIMIT 1`,
    [cleanTargetId]
  );
  if (targetRes.rows.length === 0) throw new Error('Không tìm thấy tài khoản.');
  const targetEmailLower = String(targetRes.rows[0].email || '').trim().toLowerCase();
  if ((owner.email && targetEmailLower === owner.email) || targetRes.rows[0].role === 'primary') {
    throw new Error('Forbidden: Không thể chỉnh sửa quyền của Quản trị viên chính.');
  }
  if (!params.actorIsPrimary && cleanTargetId === params.actorUserId) {
    throw new Error('Forbidden: Quản trị viên phụ không thể tự tăng quyền cho chính mình.');
  }
  if (!params.actorIsPrimary) {
    const targetCurrentPerms = normalizeAdminPermissions(targetRes.rows[0].permissions);
    if (targetCurrentPerms.some((perm) => !params.actorPermissions.includes(perm))) {
      throw new Error('Forbidden: Không thể chỉnh sửa quyền của Quản trị viên phụ có quyền cao hơn bạn.');
    }
  }

  const normalized = normalizeAdminPermissions(params.nextPermissions);
  const effectivePerms = params.actorIsPrimary
    ? normalized
    : normalized.filter((perm) => params.actorPermissions.includes(perm));
  if (effectivePerms.length === 0) {
    throw new Error('Phải giữ tối thiểu 1 quyền hợp lệ hoặc sử dụng nút Gỡ quyền Admin.');
  }

  const upd = await p.query(
    `UPDATE admin_roles SET permissions = $2::jsonb, updated_at = NOW()
     WHERE user_id = $1 AND role <> 'primary' RETURNING user_id`,
    [cleanTargetId, JSON.stringify(effectivePerms)]
  );
  if (upd.rows.length === 0) {
    throw new Error('Tài khoản này chưa xác thực quyền Co-Admin.');
  }
  return { updated: true, permissions: effectivePerms };
}

export async function revokeCoAdminInDb(params: {
  actorUserId: string;
  actorIsPrimary?: boolean;
  actorPermissions?: AdminPermissionKey[];
  targetUserId: string;
  defaultOwnerEmail: string;
}): Promise<{ revoked: boolean }> {
  const p = await ensureDbReady();
  const cleanTargetId = String(params.targetUserId || '').trim();
  if (!cleanTargetId) throw new Error('Missing targetUserId');

  const owner = await getPrimaryAdminIdentityFromDb(params.defaultOwnerEmail);
  const userRes = await p.query(
    `SELECT u.id, u.email, ar.role, ar.permissions FROM "user" u
     LEFT JOIN admin_roles ar ON ar.user_id = u.id
     WHERE u.id = $1 LIMIT 1`,
    [cleanTargetId]
  );
  if (userRes.rows.length === 0) return { revoked: false };
  const targetEmail = String(userRes.rows[0].email || '').trim().toLowerCase();
  if (
    (owner.userId && cleanTargetId === owner.userId) ||
    (owner.email && targetEmail === owner.email) ||
    userRes.rows[0].role === 'primary'
  ) {
    throw new Error('Forbidden: Tuyệt đối không thể gỡ quyền Quản trị viên chính.');
  }
  if (params.actorIsPrimary === false) {
    const actorPerms = Array.isArray(params.actorPermissions) ? params.actorPermissions : [];
    const targetPerms = normalizeAdminPermissions(userRes.rows[0].permissions);
    if (targetPerms.some((perm) => !actorPerms.includes(perm))) {
      throw new Error('Forbidden: Không thể gỡ quyền của Quản trị viên phụ có quyền cao hơn bạn.');
    }
  }

  await p.query(`DELETE FROM admin_roles WHERE user_id = $1 AND role <> 'primary'`, [cleanTargetId]);
  await p.query(
    `UPDATE admin_pending_actions SET status = 'cancelled', updated_at = NOW()
     WHERE action_type = 'co_admin_invite' AND status = 'pending' AND target_user_id = $1`,
    [cleanTargetId]
  );
  return { revoked: true };
}

export async function createPrimaryTransferRequestInDb(params: {
  fromUserId: string;
  fromEmail: string;
  targetEmail: string;
  keepOldAsCoAdmin: boolean;
  defaultOwnerEmail: string;
}): Promise<{
  action: DbPendingAdminAction;
  sourceOtp: string;
  targetOtp: string;
  targetName: string;
}> {
  const p = await ensureDbReady();
  const owner = await getPrimaryAdminIdentityFromDb(params.defaultOwnerEmail);
  const cleanFromEmail = String(params.fromEmail || '').trim().toLowerCase();
  const cleanTargetEmail = String(params.targetEmail || '').trim().toLowerCase();

  if (owner.email && cleanFromEmail !== owner.email) {
    throw new Error('Forbidden: Chỉ Quản trị viên chính hiện tại mới được khởi tạo chuyển quyền sở hữu Admin.');
  }
  if (!cleanTargetEmail || cleanTargetEmail === cleanFromEmail) {
    throw new Error('Email nhận chuyển quyền phải là tài khoản khác với Quản trị viên chính hiện tại.');
  }

  const targetRes = await p.query(
    `SELECT id, name, email FROM "user" WHERE LOWER(email) = $1 LIMIT 1`,
    [cleanTargetEmail]
  );
  if (targetRes.rows.length === 0) {
    throw new Error(`Không tìm thấy tài khoản "${cleanTargetEmail}" trên TDOCUT. Hãy yêu cầu người nhận đăng ký tài khoản trước.`);
  }
  const targetUser = targetRes.rows[0];
  const targetUserId = String(targetUser.id);
  const targetName = String(targetUser.name || cleanTargetEmail);

  const actionId = `adm_trf_${Date.now().toString(36)}_${randomBytes(5).toString('hex')}`;
  const sourceOtp = generate6DigitAdminOtp();
  const targetOtp = generate6DigitAdminOtp();
  const sourceOtpHash = hashAdminActionOtp(actionId, sourceOtp);
  const targetOtpHash = hashAdminActionOtp(actionId, targetOtp);

  const client = await p.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `UPDATE admin_pending_actions SET status = 'cancelled', updated_at = NOW()
       WHERE action_type = 'primary_transfer' AND status = 'pending'`
    );
    const ins = await client.query(
      `INSERT INTO admin_pending_actions (
         id, action_type, status, from_user_id, from_email, target_user_id, target_email,
         permissions, keep_old_as_co_admin, source_otp_hash, target_otp_hash,
         source_confirmed, target_confirmed, expires_at, created_at, updated_at
       ) VALUES (
         $1, 'primary_transfer', 'pending', $2, $3, $4, $5,
         $6::jsonb, $7, $8, $9,
         FALSE, FALSE, NOW() + INTERVAL '24 hours', NOW(), NOW()
       )
       RETURNING
         id, action_type AS "actionType", status, from_user_id AS "fromUserId", from_email AS "fromEmail",
         target_user_id AS "targetUserId", target_email AS "targetEmail", permissions,
         keep_old_as_co_admin AS "keepOldAsCoAdmin", source_confirmed AS "sourceConfirmed",
         target_confirmed AS "targetConfirmed", expires_at AS "expiresAt", created_at AS "createdAt"`,
      [
        actionId,
        params.fromUserId,
        cleanFromEmail,
        targetUserId,
        cleanTargetEmail,
        JSON.stringify(ALL_ADMIN_PERMISSIONS),
        Boolean(params.keepOldAsCoAdmin),
        sourceOtpHash,
        targetOtpHash,
      ]
    );
    await client.query('COMMIT');
    return {
      action: mapPendingAdminRow({ ...ins.rows[0], targetName }),
      sourceOtp,
      targetOtp,
      targetName,
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function confirmPrimaryTransferOtpInDb(params: {
  actionId?: string;
  side?: 'source' | 'target' | 'both';
  otp?: string;
  sourceOtp?: string;
  targetOtp?: string;
  actorUserId: string;
  actorEmail: string;
}): Promise<{
  completed: boolean;
  sourceConfirmed: boolean;
  targetConfirmed: boolean;
  newOwnerEmail: string;
  action: DbPendingAdminAction;
}> {
  const p = await ensureDbReady();
  const cleanActionId = String(params.actionId || '').trim();
  const cleanActorEmail = String(params.actorEmail || '').trim().toLowerCase();

  const client = await p.connect();
  let row: any;
  let nextSourceConfirmed = false;
  let nextTargetConfirmed = false;
  let completed = false;
  let toEmailLower = '';
  let fromEmailLower = '';
  try {
    await client.query('BEGIN');
    const lockedRes = cleanActionId
      ? await client.query(
          `SELECT * FROM admin_pending_actions WHERE id = $1 AND action_type = 'primary_transfer' FOR UPDATE`,
          [cleanActionId]
        )
      : await client.query(
          `SELECT * FROM admin_pending_actions
           WHERE action_type = 'primary_transfer' AND status = 'pending'
             AND (LOWER(from_email) = $1 OR LOWER(target_email) = $1)
           ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
          [cleanActorEmail]
        );

    if (lockedRes.rows.length === 0) {
      throw new Error('Không tìm thấy yêu cầu chuyển quyền Quản trị viên chính đang chờ xác nhận.');
    }
    row = lockedRes.rows[0];
    if (row.status !== 'pending') {
      throw new Error('Yêu cầu chuyển quyền này đã hoàn tất hoặc đã bị hủy.');
    }
    if (new Date(row.expires_at).getTime() <= Date.now()) {
      throw new Error('Yêu cầu chuyển quyền đã hết hạn. Vui lòng tạo lại yêu cầu mới.');
    }

    fromEmailLower = String(row.from_email || '').trim().toLowerCase();
    toEmailLower = String(row.target_email || '').trim().toLowerCase();
    const isSourceActor = cleanActorEmail === fromEmailLower || params.actorUserId === String(row.from_user_id);
    const isTargetActor = cleanActorEmail === toEmailLower || params.actorUserId === String(row.target_user_id);

    if (!isSourceActor && !isTargetActor) {
      throw new Error('Forbidden: Tài khoản đang đăng nhập không phải email gửi hoặc email nhận chuyển quyền.');
    }

    nextSourceConfirmed = Boolean(row.source_confirmed);
    nextTargetConfirmed = Boolean(row.target_confirmed);
    const singleOtp = String(params.otp || '').trim();
    const explicitSourceOtp = String(params.sourceOtp || (params.side === 'source' ? singleOtp : '')).trim();
    const explicitTargetOtp = String(params.targetOtp || (params.side === 'target' ? singleOtp : '')).trim();

    if (params.side === 'both') {
      if (!explicitSourceOtp || !explicitTargetOtp) {
        throw new Error('Vui lòng nhập đầy đủ cả 2 mã OTP 6 chữ số từ cả 2 email.');
      }
      if (!verifyAdminActionOtpHash(String(row.id), explicitSourceOtp, String(row.source_otp_hash || ''))) {
        throw new Error('Mã OTP từ email Quản trị viên cũ không đúng.');
      }
      if (!verifyAdminActionOtpHash(String(row.id), explicitTargetOtp, String(row.target_otp_hash || ''))) {
        throw new Error('Mã OTP từ email Quản trị viên mới không đúng.');
      }
      nextSourceConfirmed = true;
      nextTargetConfirmed = true;
    } else {
      const codeToVerify =
        params.side === 'source'
          ? explicitSourceOtp || singleOtp
          : params.side === 'target'
          ? explicitTargetOtp || singleOtp
          : singleOtp;
      if (!/^\d{6}$/.test(codeToVerify)) {
        throw new Error('Vui lòng nhập đúng mã OTP 6 chữ số từ email của bạn.');
      }
      const checkSource = params.side === 'source' || (!params.side && isSourceActor);
      const checkTarget = params.side === 'target' || (!params.side && isTargetActor);

      if (checkSource) {
        if (!isSourceActor) {
          throw new Error('Forbidden: Hãy đăng nhập bằng email Admin hiện tại để xác nhận mã nguồn.');
        }
        if (!verifyAdminActionOtpHash(String(row.id), codeToVerify, String(row.source_otp_hash || ''))) {
          throw new Error('Mã OTP xác nhận chuyển quyền của email Admin hiện tại không chính xác.');
        }
        nextSourceConfirmed = true;
      } else if (checkTarget) {
        if (!isTargetActor) {
          throw new Error('Forbidden: Hãy đăng nhập bằng email nhận quyền để xác nhận mã đích.');
        }
        if (!verifyAdminActionOtpHash(String(row.id), codeToVerify, String(row.target_otp_hash || ''))) {
          throw new Error('Mã OTP xác nhận nhận quyền từ email đích không chính xác.');
        }
        nextTargetConfirmed = true;
      }
    }

    completed = nextSourceConfirmed && nextTargetConfirmed;
    const updRes = await client.query(
      `UPDATE admin_pending_actions
       SET source_confirmed = $2,
           target_confirmed = $3,
           status = $4,
           updated_at = NOW()
       WHERE id = $1 AND status = 'pending'`,
      [row.id, nextSourceConfirmed, nextTargetConfirmed, completed ? 'completed' : 'pending']
    );
    if (updRes.rowCount !== 1) {
      throw new Error('Yêu cầu chuyển quyền này đã hoàn tất hoặc đã bị hủy.');
    }

    if (completed) {
      const ownerPayload = {
        email: toEmailLower,
        userId: String(row.target_user_id),
        transferredFrom: fromEmailLower,
        transferredAt: new Date().toISOString(),
      };
      await client.query(
        `INSERT INTO app_settings (key, value, updated_at)
         VALUES ($1, $2::jsonb, NOW())
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
        [PRIMARY_OWNER_SETTING_KEY, JSON.stringify(ownerPayload)]
      );
      await client.query(
        `INSERT INTO admin_roles (user_id, role, permissions, appointed_by_user_id, appointed_by_email, verified_at, created_at, updated_at)
         VALUES ($1, 'primary', $2::jsonb, $3, $4, NOW(), NOW(), NOW())
         ON CONFLICT (user_id) DO UPDATE SET
           role = 'primary',
           permissions = EXCLUDED.permissions,
           updated_at = NOW()`,
        [row.target_user_id, JSON.stringify(ALL_ADMIN_PERMISSIONS), row.from_user_id, fromEmailLower]
      );
      if (row.keep_old_as_co_admin) {
        await client.query(
          `INSERT INTO admin_roles (user_id, role, permissions, appointed_by_user_id, appointed_by_email, verified_at, created_at, updated_at)
           VALUES ($1, 'co_admin', $2::jsonb, $3, $4, NOW(), NOW(), NOW())
           ON CONFLICT (user_id) DO UPDATE SET
             role = 'co_admin',
             permissions = EXCLUDED.permissions,
             appointed_by_user_id = EXCLUDED.appointed_by_user_id,
             appointed_by_email = EXCLUDED.appointed_by_email,
             updated_at = NOW()`,
          [row.from_user_id, JSON.stringify(ALL_ADMIN_PERMISSIONS), row.target_user_id, toEmailLower]
        );
      } else {
        await client.query(`DELETE FROM admin_roles WHERE user_id = $1`, [row.from_user_id]);
      }
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  return {
    completed,
    sourceConfirmed: nextSourceConfirmed,
    targetConfirmed: nextTargetConfirmed,
    newOwnerEmail: completed ? toEmailLower : fromEmailLower,
    action: mapPendingAdminRow({
      ...row,
      actionType: row.action_type,
      fromUserId: row.from_user_id,
      fromEmail: row.from_email,
      targetUserId: row.target_user_id,
      targetEmail: row.target_email,
      keepOldAsCoAdmin: row.keep_old_as_co_admin,
      sourceConfirmed: nextSourceConfirmed,
      targetConfirmed: nextTargetConfirmed,
      status: completed ? 'completed' : 'pending',
      expiresAt: row.expires_at,
      createdAt: row.created_at,
    }),
  };
}

export async function cancelPendingAdminActionInDb(params: {
  actionId: string;
  actorUserId: string;
  actorEmail: string;
  actorIsPrimary: boolean;
}): Promise<{ cancelled: boolean }> {
  const p = await ensureDbReady();
  const cleanId = String(params.actionId || '').trim();
  const cleanActorEmail = String(params.actorEmail || '').trim().toLowerCase();
  if (!cleanId) throw new Error('Missing actionId');
  const res = await p.query(
    `SELECT id, from_user_id, from_email, target_email FROM admin_pending_actions WHERE id = $1 AND status = 'pending' LIMIT 1`,
    [cleanId]
  );
  if (res.rows.length === 0) return { cancelled: false };
  const r = res.rows[0];
  const allowed =
    params.actorIsPrimary ||
    params.actorUserId === String(r.from_user_id) ||
    cleanActorEmail === String(r.from_email || '').trim().toLowerCase() ||
    cleanActorEmail === String(r.target_email || '').trim().toLowerCase();
  if (!allowed) {
    throw new Error('Forbidden: Bạn không có quyền hủy yêu cầu này.');
  }
  await p.query(`UPDATE admin_pending_actions SET status = 'cancelled', updated_at = NOW() WHERE id = $1`, [cleanId]);
  return { cancelled: true };
}

export const MAX_CLOUD_ASSET_BYTES = 25 * 1024 * 1024;
export const MAX_CLOUD_CHUNK_BYTES = 2 * 1024 * 1024;

export interface DbProjectAssetManifestItem {
  storageKey: string;
  mimeType: string;
  byteSize: number;
  totalChunks: number;
  uploadedChunks: number;
  complete: boolean;
}

export async function getUploadedAssetKeysForProjectFromDb(
  projectId: string
): Promise<DbProjectAssetManifestItem[]> {
  const p = await ensureDbReady();
  const res = await p.query(
    `
    SELECT
      storage_key AS "storageKey",
      MAX(mime_type) AS "mimeType",
      MAX(byte_size)::float AS "byteSize",
      MAX(total_chunks)::int AS "totalChunks",
      COUNT(*)::int AS "uploadedChunks"
    FROM project_asset_chunks
    WHERE project_id = $1
    GROUP BY storage_key;
    `,
    [projectId]
  );
  return res.rows.map((r) => {
    const totalChunks = Math.max(1, Number(r.totalChunks || 1));
    const uploadedChunks = Math.max(0, Number(r.uploadedChunks || 0));
    return {
      storageKey: String(r.storageKey),
      mimeType: String(r.mimeType || 'application/octet-stream'),
      byteSize: Number(r.byteSize || 0),
      totalChunks,
      uploadedChunks,
      complete: uploadedChunks >= totalChunks,
    };
  });
}

export async function upsertProjectAssetChunkInDb(params: {
  projectId: string;
  storageKey: string;
  chunkIndex: number;
  totalChunks: number;
  mimeType: string;
  byteSize: number;
  chunkBase64: string;
}): Promise<{ stored: boolean; chunkIndex: number }> {
  const projectId = String(params.projectId || '').trim();
  const storageKey = String(params.storageKey || '').trim().slice(0, 512);
  const chunkIndex = Number(params.chunkIndex);
  const totalChunks = Number(params.totalChunks);
  const byteSize = Math.max(0, Number(params.byteSize || 0));
  const mimeType = String(params.mimeType || 'application/octet-stream').trim().slice(0, 128);
  const rawBase64 = String(params.chunkBase64 || '').trim();

  if (!projectId || !storageKey) {
    throw new Error('Missing projectId or storageKey');
  }
  if (!Number.isInteger(totalChunks) || totalChunks < 1 || totalChunks > 24) {
    throw new Error('Invalid totalChunks (1..24)');
  }
  if (!Number.isInteger(chunkIndex) || chunkIndex < 0 || chunkIndex >= totalChunks) {
    throw new Error('Invalid chunkIndex');
  }
  if (byteSize > MAX_CLOUD_ASSET_BYTES) {
    throw new Error('Asset exceeds 25 MB cloud sync limit');
  }
  if (!rawBase64) {
    throw new Error('Missing chunkBase64 payload');
  }

  const buffer = Buffer.from(rawBase64, 'base64');
  if (buffer.length === 0 || buffer.length > MAX_CLOUD_CHUNK_BYTES) {
    throw new Error('Invalid chunk byte length');
  }

  const p = await ensureDbReady();
  const client = await p.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`${projectId}::${storageKey}`]);
    const sizeRes = await client.query(
      `SELECT COALESCE(SUM(octet_length(chunk_data)), 0)::float AS total
       FROM project_asset_chunks
       WHERE project_id = $1 AND storage_key = $2 AND chunk_index <> $3`,
      [projectId, storageKey, chunkIndex]
    );
    const existingOtherBytes = Number(sizeRes.rows[0]?.total || 0);
    if (existingOtherBytes + buffer.length > MAX_CLOUD_ASSET_BYTES) {
      throw new Error('Asset exceeds 25 MB cloud sync limit');
    }
    if (chunkIndex === 0) {
      await client.query(
        `DELETE FROM project_asset_chunks WHERE project_id = $1 AND storage_key = $2 AND chunk_index >= $3`,
        [projectId, storageKey, totalChunks]
      );
    }

    await client.query(
      `
      INSERT INTO project_asset_chunks (
        project_id, storage_key, chunk_index, total_chunks, mime_type, byte_size, chunk_data, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
      ON CONFLICT (project_id, storage_key, chunk_index) DO UPDATE SET
        total_chunks = EXCLUDED.total_chunks,
        mime_type = EXCLUDED.mime_type,
        byte_size = EXCLUDED.byte_size,
        chunk_data = EXCLUDED.chunk_data,
        created_at = NOW();
      `,
      [projectId, storageKey, chunkIndex, totalChunks, mimeType, byteSize, buffer]
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  return { stored: true, chunkIndex };
}

export async function getProjectAssetChunkFromDb(
  projectId: string,
  storageKey: string,
  chunkIndex: number = 0
): Promise<{
  storageKey: string;
  chunkIndex: number;
  totalChunks: number;
  mimeType: string;
  byteSize: number;
  chunkBase64: string;
} | null> {
  const cleanProjectId = String(projectId || '').trim();
  const cleanKey = String(storageKey || '').trim();
  if (!cleanProjectId || !cleanKey) return null;
  const idx = Math.max(0, Math.floor(Number(chunkIndex) || 0));

  const p = await ensureDbReady();
  const res = await p.query(
    `
    SELECT
      storage_key AS "storageKey",
      chunk_index AS "chunkIndex",
      total_chunks AS "totalChunks",
      mime_type AS "mimeType",
      byte_size::float AS "byteSize",
      chunk_data AS "chunkData"
    FROM project_asset_chunks
    WHERE project_id = $1 AND storage_key = $2 AND chunk_index = $3
    LIMIT 1;
    `,
    [cleanProjectId, cleanKey, idx]
  );
  if (res.rows.length === 0) return null;
  const row = res.rows[0];
  const rawBuf = Buffer.isBuffer(row.chunkData)
    ? row.chunkData
    : Buffer.from(row.chunkData);
  return {
    storageKey: String(row.storageKey),
    chunkIndex: Number(row.chunkIndex),
    totalChunks: Math.max(1, Number(row.totalChunks || 1)),
    mimeType: String(row.mimeType || 'application/octet-stream'),
    byteSize: Number(row.byteSize || 0),
    chunkBase64: rawBuf.toString('base64'),
  };
}
