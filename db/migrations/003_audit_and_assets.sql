-- ============================================================================
-- Migration 003: Studio Project Assets & Audit Logs
-- Idempotent PostgreSQL / Neon DDL safe to re-run on existing instances
-- ============================================================================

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

CREATE INDEX IF NOT EXISTS idx_project_assets_pid_created
  ON project_assets (project_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_project_assets_kind
  ON project_assets (project_id, asset_kind);

CREATE INDEX IF NOT EXISTS idx_project_assets_proxy_status
  ON project_assets (proxy_status)
  WHERE proxy_status <> 'none';

CREATE INDEX IF NOT EXISTS idx_project_assets_metadata_gin
  ON project_assets USING GIN (metadata);

CREATE INDEX IF NOT EXISTS idx_project_audit_logs_pid_created
  ON project_audit_logs (project_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_project_audit_logs_action
  ON project_audit_logs (action, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_project_audit_logs_severity
  ON project_audit_logs (project_id, severity)
  WHERE severity IN ('warn', 'error');

CREATE INDEX IF NOT EXISTS idx_project_audit_logs_details_gin
  ON project_audit_logs USING GIN (details);
