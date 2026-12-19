-- ============================================================================
-- Migration 006: Auth Ownership (user_id) for Projects & Settings
-- ============================================================================

ALTER TABLE projects
  ADD COLUMN IF NOT EXISTS user_id TEXT;

ALTER TABLE app_settings
  ADD COLUMN IF NOT EXISTS user_id TEXT;

CREATE INDEX IF NOT EXISTS idx_projects_user_id
  ON projects (user_id);

CREATE INDEX IF NOT EXISTS idx_app_settings_user_id
  ON app_settings (user_id);
