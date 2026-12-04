-- Economic calendar from MT5's built-in calendar (uploaded by a trusted founder/admin Trader), and Trader 1.2 sync state.
CREATE TABLE IF NOT EXISTS econ_events (
  id bigint PRIMARY KEY,                 -- MT5 calendar value id
  event_id bigint NOT NULL,
  t timestamptz NOT NULL,                -- event time in UTC
  currency text NOT NULL,
  country text,
  importance smallint NOT NULL CHECK (importance BETWEEN 0 AND 3),  -- 0 none, 1 low, 2 moderate, 3 high
  name text NOT NULL,
  actual numeric, forecast numeric, previous numeric, revised numeric,
  source_url text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS econ_events_t ON econ_events (t);
CREATE INDEX IF NOT EXISTS econ_events_cur_t ON econ_events (currency, t);
ALTER TABLE engine_settings ADD COLUMN IF NOT EXISTS calendar_synced_at timestamptz;
ALTER TABLE engine_settings ADD COLUMN IF NOT EXISTS calendar_history_done boolean NOT NULL DEFAULT false;
