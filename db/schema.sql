-- ============================================================================
-- TDO-CUT Studio — Canonical PostgreSQL / Neon Serverless Schema
-- Consolidated idempotent DDL matching src/server/db.ts + db/migrations/*
-- ============================================================================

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

ALTER TABLE projects
  ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_projects_updated_at
  ON projects (updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_projects_is_deleted
  ON projects (is_deleted_in_trash);

CREATE INDEX IF NOT EXISTS idx_projects_active_updated_at
  ON projects (updated_at DESC)
  WHERE is_deleted_in_trash = FALSE;

CREATE INDEX IF NOT EXISTS idx_projects_clips_gin
  ON projects USING GIN (clips);

CREATE INDEX IF NOT EXISTS idx_projects_metadata_gin
  ON projects USING GIN (metadata);

-- Persistent workspace settings & non-secret preferences
CREATE TABLE IF NOT EXISTS app_settings (
  key VARCHAR(128) PRIMARY KEY,
  value JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Project revision snapshots (supports Timeline Diff checkpoints across devices)
CREATE TABLE IF NOT EXISTS project_snapshots (
  id VARCHAR(255) PRIMARY KEY,
  project_id VARCHAR(255) NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  label VARCHAR(255) NOT NULL DEFAULT 'Checkpoint',
  source VARCHAR(64) NOT NULL DEFAULT 'manual',
  clips JSONB NOT NULL DEFAULT '[]'::jsonb,
  version INT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE project_snapshots
  ADD COLUMN IF NOT EXISTS version INT NOT NULL DEFAULT 1;

CREATE INDEX IF NOT EXISTS idx_project_snapshots_pid
  ON project_snapshots (project_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_project_snapshots_pid_version
  ON project_snapshots (project_id, version DESC);

CREATE INDEX IF NOT EXISTS idx_project_snapshots_clips_gin
  ON project_snapshots USING GIN (clips);

-- Project media assets & proxy tracking
CREATE TABLE IF NOT EXISTS project_assets (
  id VARCHAR(255) PRIMARY KEY,
  project_id VARCHAR(255) NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  asset_kind VARCHAR(32) NOT NULL DEFAULT 'video'
    CHECK (asset_kind IN ('video', 'audio', 'image', 'subtitle', 'proxy', 'thumbnail_strip', 'waveform', 'lut', 'other')),
  name VARCHAR(255) NOT NULL CHECK (char_length(trim(name)) > 0),
  storage_key TEXT NOT NULL CHECK (char_length(trim(storage_key)) > 0),
  mime_type VARCHAR(128) NOT NULL DEFAULT 'application/octet-stream',
  byte_size BIGINT NOT NULL DEFAULT 0 CHECK (byte_size >= 0),
  duration_sec NUMERIC(10, 3) NOT NULL DEFAULT 0 CHECK (duration_sec >= 0),
  width INT CHECK (width IS NULL OR width > 0),
  height INT CHECK (height IS NULL OR height > 0),
  checksum_sha256 CHAR(64) CHECK (checksum_sha256 IS NULL OR checksum_sha256 ~ '^[0-9a-fA-F]{64}$'),
  proxy_status VARCHAR(32) NOT NULL DEFAULT 'none'
    CHECK (proxy_status IN ('none', 'pending', 'ready', 'failed')),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_project_assets_project_storage UNIQUE (project_id, storage_key)
);

CREATE TABLE IF NOT EXISTS project_audit_logs (
  id VARCHAR(255) PRIMARY KEY,
  project_id VARCHAR(255) NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  actor VARCHAR(128) NOT NULL DEFAULT 'studio_user' CHECK (char_length(trim(actor)) > 0),
  action VARCHAR(64) NOT NULL CHECK (char_length(trim(action)) > 0),
  entity_type VARCHAR(64) NOT NULL DEFAULT 'timeline',
  entity_id VARCHAR(255),
  severity VARCHAR(16) NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warn', 'error')),
  snapshot_version INT CHECK (snapshot_version IS NULL OR snapshot_version >= 1),
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_project_assets_pid_created ON project_assets (project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_project_assets_kind ON project_assets (project_id, asset_kind);
CREATE INDEX IF NOT EXISTS idx_project_assets_proxy_status ON project_assets (proxy_status) WHERE proxy_status <> 'none';
CREATE INDEX IF NOT EXISTS idx_project_assets_metadata_gin ON project_assets USING GIN (metadata);
CREATE INDEX IF NOT EXISTS idx_project_audit_logs_pid_created ON project_audit_logs (project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_project_audit_logs_action ON project_audit_logs (action, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_project_audit_logs_severity ON project_audit_logs (project_id, severity) WHERE severity IN ('warn', 'error');
CREATE INDEX IF NOT EXISTS idx_project_audit_logs_details_gin ON project_audit_logs USING GIN (details);

-- User & Workspace Registry (identifies devices/accounts syncing to Neon PostgreSQL)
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

ALTER TABLE projects
  ADD COLUMN IF NOT EXISTS workspace_id VARCHAR(255);

CREATE INDEX IF NOT EXISTS idx_projects_workspace_id
  ON projects (workspace_id);

CREATE INDEX IF NOT EXISTS idx_user_workspaces_last_seen
  ON user_workspaces (last_seen_at DESC);

-- ============================================================================
-- Better Auth Core Authentication Tables (public schema)
-- ============================================================================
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

ALTER TABLE projects
  ADD COLUMN IF NOT EXISTS user_id TEXT;

ALTER TABLE app_settings
  ADD COLUMN IF NOT EXISTS user_id TEXT;

CREATE INDEX IF NOT EXISTS idx_projects_user_id ON projects (user_id);
CREATE INDEX IF NOT EXISTS idx_app_settings_user_id ON app_settings (user_id);

-- Delegated Co-Admin permissions & dual-confirmation Primary Admin ownership transfer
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
