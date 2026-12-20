-- 007_admin_rbac.sql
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
