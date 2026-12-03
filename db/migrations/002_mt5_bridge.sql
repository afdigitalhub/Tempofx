-- TEMPOFX Phase 2: MT5 bridge. Adds only new columns and tables; nothing from Phase 1 is changed or removed.

ALTER TABLE trading_accounts
  ADD COLUMN IF NOT EXISTS last_error text,
  ADD COLUMN IF NOT EXISTS last_error_at timestamptz,
  ADD COLUMN IF NOT EXISTS bridge_version text,
  ADD COLUMN IF NOT EXISTS deals_cursor bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS sync_count bigint NOT NULL DEFAULT 0;

-- One active key per account. Only a SHA-256 of the key is stored; the key itself is shown to the owner once.
CREATE TABLE IF NOT EXISTS bridge_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES trading_accounts(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  hint text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
CREATE INDEX IF NOT EXISTS bridge_tokens_account_idx ON bridge_tokens(account_id);

-- Latest account figures reported by MT5.
CREATE TABLE IF NOT EXISTS account_snapshots (
  account_id uuid PRIMARY KEY REFERENCES trading_accounts(id) ON DELETE CASCADE,
  balance numeric(18,2) NOT NULL,
  equity numeric(18,2) NOT NULL,
  margin numeric(18,2) NOT NULL,
  margin_free numeric(18,2) NOT NULL,
  margin_level numeric(18,2),
  currency text NOT NULL,
  leverage integer,
  company text,
  trade_mode text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Open positions: replaced in full on every sync.
CREATE TABLE IF NOT EXISTS account_positions (
  account_id uuid NOT NULL REFERENCES trading_accounts(id) ON DELETE CASCADE,
  ticket bigint NOT NULL,
  symbol text NOT NULL,
  side text NOT NULL CHECK (side IN ('BUY','SELL')),
  volume numeric(14,2) NOT NULL,
  price_open numeric(20,6) NOT NULL,
  sl numeric(20,6),
  tp numeric(20,6),
  price_current numeric(20,6),
  swap numeric(18,2) NOT NULL DEFAULT 0,
  profit numeric(18,2) NOT NULL DEFAULT 0,
  opened_at timestamptz,
  magic bigint,
  comment text,
  PRIMARY KEY (account_id, ticket)
);

-- Every deal from MT5 history (trades, deposits, withdrawals). Deals never change, so they are stored once.
CREATE TABLE IF NOT EXISTS account_deals (
  account_id uuid NOT NULL REFERENCES trading_accounts(id) ON DELETE CASCADE,
  ticket bigint NOT NULL,
  position_id bigint,
  order_id bigint,
  deal_time timestamptz NOT NULL,
  deal_type integer NOT NULL,
  entry integer NOT NULL,
  reason integer,
  symbol text,
  volume numeric(14,2),
  price numeric(20,6),
  sl numeric(20,6),
  tp numeric(20,6),
  commission numeric(18,2) NOT NULL DEFAULT 0,
  swap numeric(18,2) NOT NULL DEFAULT 0,
  fee numeric(18,2) NOT NULL DEFAULT 0,
  profit numeric(18,2) NOT NULL DEFAULT 0,
  magic bigint,
  comment text,
  PRIMARY KEY (account_id, ticket)
);
CREATE INDEX IF NOT EXISTS account_deals_time_idx ON account_deals(account_id, deal_time);

-- Connection history shown on the dashboard (connected, errors, reconnects).
CREATE TABLE IF NOT EXISTS sync_events (
  id bigserial PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES trading_accounts(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('connected','reconnected','error','key_created','key_revoked')),
  message text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sync_events_account_idx ON sync_events(account_id, created_at DESC);
