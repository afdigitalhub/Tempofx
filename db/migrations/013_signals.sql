-- Stages 2 and 3 of the final scope: Signal Centre and the three trading modes.
-- A signal is a complete setup found by the approved strategy on genuine MT5 candles, with its entry, stop loss, take profit,
-- reward-to-risk, quality score and explanation. Its life is recorded: active/pending → executed → won/lost/breakeven,
-- or expired, failed, rejected (by a risk limit) or declined (by the member). Nothing is ever back-filled or invented.

-- Each account chooses how the bot acts on a signal:
--   signals = Signals Only (no order is ever sent), manual = Manual Approval (the member approves each order), auto = Automated
ALTER TABLE engine_settings ADD COLUMN IF NOT EXISTS exec_mode text NOT NULL DEFAULT 'auto';
DO $$ BEGIN
  ALTER TABLE engine_settings ADD CONSTRAINT engine_settings_exec_mode_check CHECK (exec_mode IN ('signals','manual','auto'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- New decision outcomes: 'signal' (Signals Only: recorded, never executed) and 'awaiting' (Manual Approval: waiting for the member)
ALTER TABLE engine_decisions DROP CONSTRAINT IF EXISTS engine_decisions_outcome_check;
ALTER TABLE engine_decisions ADD CONSTRAINT engine_decisions_outcome_check
  CHECK (outcome IN ('no_setup','rejected','order','filled','failed','blocked','signal','awaiting','declined','expired'));

CREATE TABLE IF NOT EXISTS signals (
  id             bigserial PRIMARY KEY,
  account_id     uuid NOT NULL REFERENCES trading_accounts(id) ON DELETE CASCADE,
  user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  decision_id    bigint UNIQUE REFERENCES engine_decisions(id) ON DELETE SET NULL,
  symbol         text NOT NULL,
  timeframe      text NOT NULL DEFAULT 'M5',
  strategy       text NOT NULL,
  params_version int,
  mode           text NOT NULL CHECK (mode IN ('signals','manual','auto')),
  account_type   text NOT NULL DEFAULT 'Demo',
  side           text NOT NULL CHECK (side IN ('BUY','SELL')),
  entry          numeric(20,6) NOT NULL,
  sl             numeric(20,6) NOT NULL,
  tp             numeric(20,6) NOT NULL,
  rr             numeric(6,2),
  score          numeric(5,1),
  score_parts    jsonb,
  volume         numeric(14,2),
  risk_money     numeric(18,2),
  digits         int,
  explanation    text,
  invalidation   text,
  status         text NOT NULL CHECK (status IN ('active','pending','executed','won','lost','breakeven','expired','failed','rejected','declined')),
  status_reason  text,
  bar_time       timestamptz NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  expires_at     timestamptz NOT NULL,
  approved_at    timestamptz,
  approved_by    uuid REFERENCES users(id) ON DELETE SET NULL,
  executed_at    timestamptz,
  ticket         bigint,
  fill_price     numeric(20,6),
  closed_at      timestamptz,
  exit_price     numeric(20,6),
  result_r       numeric(8,2),
  net            numeric(18,2),
  outcome_source text CHECK (outcome_source IN ('trade','price'))
);
CREATE INDEX IF NOT EXISTS signals_account_time ON signals (account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS signals_open ON signals (status) WHERE status IN ('active','pending','executed');
