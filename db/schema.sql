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
