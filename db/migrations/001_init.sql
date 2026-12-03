-- TEMPOFX initial schema (Phase 1): users, sessions, settings, trading accounts, logs.
CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  display_name text NOT NULL DEFAULT '',
  username text UNIQUE,
  role text NOT NULL DEFAULT 'trader' CHECK (role IN ('founder','admin','trader')),
  referral_code text NOT NULL UNIQUE,
  referred_by uuid REFERENCES users(id) ON DELETE SET NULL,
  email_verified boolean NOT NULL DEFAULT false,
  photo text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz
);
CREATE TABLE IF NOT EXISTS sessions (
  id text PRIMARY KEY,                 -- SHA-256 of the cookie token; the token itself is never stored
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id);
CREATE TABLE IF NOT EXISTS user_settings (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS trading_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  broker text NOT NULL DEFAULT 'Exness',
  platform text NOT NULL DEFAULT 'MT5',
  account_type text NOT NULL CHECK (account_type IN ('Demo','Real')),
  login text NOT NULL,                 -- MT5 account number only; no passwords are ever stored
  server text NOT NULL,
  currency text NOT NULL DEFAULT 'USD',
  status text NOT NULL DEFAULT 'pending_bridge',
  ownership_verified boolean NOT NULL DEFAULT false,
  last_sync_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, login, server)
);
CREATE TABLE IF NOT EXISTS activity_log (
  id bigserial PRIMARY KEY,
  user_id uuid REFERENCES users(id) ON DELETE CASCADE,
  action text NOT NULL,
  ip text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS activity_user_idx ON activity_log(user_id, created_at DESC);
CREATE TABLE IF NOT EXISTS error_log (
  id bigserial PRIMARY KEY,
  path text,
  message text,
  created_at timestamptz NOT NULL DEFAULT now()
);
