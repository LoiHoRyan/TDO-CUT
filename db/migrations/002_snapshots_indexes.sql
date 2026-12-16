-- ============================================================================
-- Migration 002: Snapshot Versioning & JSONB / Timeline Query Indexes
-- Idempotent DDL safe to re-run on existing Neon/PostgreSQL instances
-- ============================================================================

ALTER TABLE project_snapshots
  ADD COLUMN IF NOT EXISTS version INT NOT NULL DEFAULT 1;

CREATE INDEX IF NOT EXISTS idx_projects_updated_at
  ON projects (updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_projects_is_deleted
  ON projects (is_deleted_in_trash);

CREATE INDEX IF NOT EXISTS idx_projects_active_updated_at
  ON projects (updated_at DESC)
  WHERE is_deleted_in_trash = FALSE;

CREATE INDEX IF NOT EXISTS idx_project_snapshots_pid
  ON project_snapshots (project_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_project_snapshots_pid_version
  ON project_snapshots (project_id, version DESC);

CREATE INDEX IF NOT EXISTS idx_projects_clips_gin
  ON projects USING GIN (clips);

CREATE INDEX IF NOT EXISTS idx_projects_metadata_gin
  ON projects USING GIN (metadata);

CREATE INDEX IF NOT EXISTS idx_project_snapshots_clips_gin
  ON project_snapshots USING GIN (clips);
