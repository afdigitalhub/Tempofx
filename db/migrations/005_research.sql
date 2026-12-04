-- Private strategy research runs (Phase 4 · MTF v2 development).
-- Rows are created only by the platform operator directly in the database; there is no API to read or write them,
-- so members never see research and research can never change a bot. Results describe past data only.
CREATE TABLE IF NOT EXISTS research_runs (
  id bigserial PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES trading_accounts(id) ON DELETE CASCADE,
  label text NOT NULL DEFAULT '',
  spec jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','running','done','failed')),
  result jsonb,
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz
);
CREATE INDEX IF NOT EXISTS research_runs_pending ON research_runs (status, created_at);
