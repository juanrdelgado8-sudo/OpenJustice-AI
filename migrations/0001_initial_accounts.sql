-- OpenJustice AI account foundation
-- Apply only to a newly created D1 database after review.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  user_id TEXT PRIMARY KEY,
  email_normalized TEXT NOT NULL UNIQUE,
  email_display TEXT NOT NULL,
  account_status TEXT NOT NULL DEFAULT 'active'
    CHECK (account_status IN ('active', 'suspended', 'deletion_pending')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS auth_challenges (
  challenge_id TEXT PRIMARY KEY,
  email_normalized TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  purpose TEXT NOT NULL DEFAULT 'sign_in'
    CHECK (purpose IN ('sign_in', 'email_change')),
  expires_at INTEGER NOT NULL,
  consumed_at INTEGER,
  failed_attempts INTEGER NOT NULL DEFAULT 0
    CHECK (failed_attempts >= 0 AND failed_attempts <= 10),
  created_at INTEGER NOT NULL
) STRICT;

CREATE INDEX IF NOT EXISTS idx_auth_challenges_email_created
  ON auth_challenges (email_normalized, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_auth_challenges_expiry
  ON auth_challenges (expires_at);

CREATE TABLE IF NOT EXISTS sessions (
  session_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  revoked_at INTEGER,
  FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
) STRICT;
CREATE INDEX IF NOT EXISTS idx_sessions_user_active
  ON sessions (user_id, expires_at, revoked_at);

CREATE TABLE IF NOT EXISTS research_records (
  research_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  question_text TEXT NOT NULL,
  answer_text TEXT NOT NULL,
  jurisdiction TEXT NOT NULL DEFAULT '',
  area_of_law TEXT NOT NULL DEFAULT '',
  case_type TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
) STRICT;
CREATE INDEX IF NOT EXISTS idx_research_user_created
  ON research_records (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS download_records (
  download_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  research_id TEXT,
  file_name TEXT NOT NULL,
  content_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  created_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
  FOREIGN KEY (research_id) REFERENCES research_records(research_id) ON DELETE SET NULL
) STRICT;
CREATE INDEX IF NOT EXISTS idx_downloads_user_created
  ON download_records (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS security_audit_events (
  event_id TEXT PRIMARY KEY,
  user_id TEXT,
  event_type TEXT NOT NULL,
  target_type TEXT NOT NULL DEFAULT '',
  target_id TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE SET NULL
) STRICT;
CREATE INDEX IF NOT EXISTS idx_audit_user_created
  ON security_audit_events (user_id, created_at DESC);
