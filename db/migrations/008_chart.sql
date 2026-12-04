-- Stage 3: professional chart. New tables only; nothing existing is changed except allowing a third key type.

-- Read-only Chart Feed keys (tfxc_): they can only upload market data for their own account.
ALTER TABLE bridge_tokens DROP CONSTRAINT IF EXISTS bridge_tokens_scope_check;
ALTER TABLE bridge_tokens ADD CONSTRAINT bridge_tokens_scope_check CHECK (scope IN ('read','trade','chart'));

-- MT5's own candles per timeframe (minutes: 1,5,15,30,60,240,1440), with tick volume. t = bar open time in UTC seconds.
CREATE TABLE IF NOT EXISTS chart_bars (
  account_id uuid NOT NULL REFERENCES trading_accounts(id) ON DELETE CASCADE,
  symbol text NOT NULL,
  tf smallint NOT NULL CHECK (tf IN (1,5,15,30,60,240,1440)),
  t bigint NOT NULL,
  o numeric(20,6) NOT NULL, h numeric(20,6) NOT NULL, l numeric(20,6) NOT NULL, c numeric(20,6) NOT NULL,
  tv bigint NOT NULL DEFAULT 0,          -- MT5 tick volume (number of price changes), not traded volume
  sp integer NOT NULL DEFAULT 0,         -- spread in points
  PRIMARY KEY (account_id, symbol, tf, t)
);

-- Latest state of each account's Chart Feed (also kept in memory for live updates).
CREATE TABLE IF NOT EXISTS chart_feed (
  account_id uuid PRIMARY KEY REFERENCES trading_accounts(id) ON DELETE CASCADE,
  symbol text NOT NULL,
  digits smallint NOT NULL DEFAULT 5,
  point numeric(20,10) NOT NULL DEFAULT 0.00001,
  gmt_offset integer NOT NULL DEFAULT 0,
  bid numeric(20,6), ask numeric(20,6),
  tick_at timestamptz,                   -- time of the last MT5 tick (broker clock converted to UTC)
  moved_at timestamptz,                  -- when bid/ask last changed
  received_at timestamptz,               -- when TEMPOFX last heard from the feed
  forming jsonb,                         -- forming bar per timeframe
  ind jsonb,                             -- MT5's own MA/RSI/ATR on the last closed bar, per timeframe (for verification)
  feed_version text,
  history_done jsonb NOT NULL DEFAULT '{}'::jsonb
);

-- Each member's own chart drawings. Never shared.
CREATE TABLE IF NOT EXISTS chart_drawings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  symbol text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('hline','trend','rect','zone','fib','text')),
  data jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS chart_drawings_user_symbol ON chart_drawings (user_id, symbol);
