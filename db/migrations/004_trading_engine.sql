-- TEMPOFX Phase 4: trading engine (demo only), decision log, broker history, backtests.
-- Adds only new tables and columns; nothing from Phases 1-3 is changed or removed.

-- Keys now have a scope: 'read' (the Phase 2 bridge, unchanged) or 'trade' (the new TEMPOFX Trader).
-- A read key can never place a trade.
ALTER TABLE bridge_tokens ADD COLUMN IF NOT EXISTS scope text NOT NULL DEFAULT 'read';
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'bridge_tokens_scope_check') THEN
    ALTER TABLE bridge_tokens ADD CONSTRAINT bridge_tokens_scope_check CHECK (scope IN ('read','trade'));
  END IF;
END $$;

-- One engine per trading account, owned by that account's member. Live mode does not exist in the schema.
CREATE TABLE IF NOT EXISTS engine_settings (
  account_id uuid PRIMARY KEY REFERENCES trading_accounts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  state text NOT NULL DEFAULT 'off' CHECK (state IN ('off','running','paused','stopped')),
  mode text NOT NULL DEFAULT 'demo' CHECK (mode IN ('demo')),
  symbol text NOT NULL DEFAULT 'EURUSD',
  params jsonb NOT NULL,
  params_version integer NOT NULL DEFAULT 1,
  approved_backtest_id uuid,
  approved_at timestamptz,
  command text,
  command_at timestamptz,
  peak_equity numeric(18,2),
  last_tick_at timestamptz,
  last_poll_at timestamptz,
  last_analysis jsonb,
  trader_version text,
  trader_status text,
  history_request jsonb,
  last_bars jsonb,
  last_quote jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Every evaluation on a closed M5 candle: no setup, rejected (with reason), order sent, filled or failed.
CREATE TABLE IF NOT EXISTS engine_decisions (
  id bigserial PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES trading_accounts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  symbol text NOT NULL,
  bar_time timestamptz NOT NULL,
  outcome text NOT NULL CHECK (outcome IN ('no_setup','rejected','order','filled','failed','blocked')),
  side text,
  stage text,
  reason text NOT NULL,
  analysis jsonb,
  entry numeric(20,6),
  sl numeric(20,6),
  tp numeric(20,6),
  volume numeric(14,2),
  risk_money numeric(18,2),
  spread_pips numeric(8,2),
  params_version integer,
  ticket bigint,
  fill_price numeric(20,6),
  exec_message text,
  executed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (account_id, symbol, bar_time)
);
CREATE INDEX IF NOT EXISTS engine_decisions_recent_idx ON engine_decisions(account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS engine_decisions_setups_idx ON engine_decisions(account_id, created_at DESC) WHERE outcome <> 'no_setup';

-- Owner actions on the engine (start, pause, resume, emergency stop, approvals).
CREATE TABLE IF NOT EXISTS engine_events (
  id bigserial PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES trading_accounts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  action text NOT NULL,
  detail text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS engine_events_idx ON engine_events(account_id, created_at DESC);

-- The member's own broker M5 history, uploaded by the TEMPOFX Trader for backtests. t = broker time (seconds).
CREATE TABLE IF NOT EXISTS candles (
  account_id uuid NOT NULL REFERENCES trading_accounts(id) ON DELETE CASCADE,
  symbol text NOT NULL,
  t bigint NOT NULL,
  o numeric(20,6) NOT NULL,
  h numeric(20,6) NOT NULL,
  l numeric(20,6) NOT NULL,
  c numeric(20,6) NOT NULL,
  s integer NOT NULL DEFAULT 0,
  PRIMARY KEY (account_id, symbol, t)
);

-- Contract details reported by MT5 (tick value, lot limits...), needed for sizing in backtests.
CREATE TABLE IF NOT EXISTS symbol_specs (
  account_id uuid NOT NULL REFERENCES trading_accounts(id) ON DELETE CASCADE,
  symbol text NOT NULL,
  spec jsonb NOT NULL,
  gmt_offset integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, symbol)
);

CREATE TABLE IF NOT EXISTS backtests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES trading_accounts(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','done','failed')),
  symbol text NOT NULL,
  params jsonb NOT NULL,
  params_hash text NOT NULL,
  risk jsonb NOT NULL,
  opts jsonb NOT NULL,
  result jsonb,
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
CREATE INDEX IF NOT EXISTS backtests_user_idx ON backtests(user_id, created_at DESC);
