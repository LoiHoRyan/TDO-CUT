-- ============================================================================
-- Migration 004: User Workspaces Registry & Project Workspace Column
-- Idempotent PostgreSQL / Neon DDL safe to re-run on existing instances
-- ============================================================================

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
