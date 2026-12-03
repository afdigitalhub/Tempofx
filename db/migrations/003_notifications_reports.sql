-- TEMPOFX Phase 3: notifications, delivery log, push subscriptions, scheduled reports, equity history.
-- Adds only new tables and columns; nothing from Phases 1-2 is changed or removed.

ALTER TABLE trading_accounts
  ADD COLUMN IF NOT EXISTS sync_state text NOT NULL DEFAULT 'unknown',
  ADD COLUMN IF NOT EXISTS peak_equity numeric(18,2),
  ADD COLUMN IF NOT EXISTS flows_total numeric(18,2);

-- One row per alert. event_key makes every alert idempotent: the same event can never notify twice.
CREATE TABLE IF NOT EXISTS notifications (
  id bigserial PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  account_id uuid REFERENCES trading_accounts(id) ON DELETE CASCADE,
  kind text NOT NULL,
  event_key text NOT NULL,
  title text NOT NULL,
  body text,
  severity text NOT NULL DEFAULT 'info' CHECK (severity IN ('info','good','warn','critical')),
  data jsonb,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, event_key)
);
CREATE INDEX IF NOT EXISTS notifications_user_idx ON notifications(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS notifications_unread_idx ON notifications(user_id) WHERE read_at IS NULL;

-- Email and push delivery attempts, with automatic retries.
CREATE TABLE IF NOT EXISTS deliveries (
  id bigserial PRIMARY KEY,
  notification_id bigint NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('email','push')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','failed')),
  attempts integer NOT NULL DEFAULT 0,
  last_error text,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (notification_id, channel)
);
CREATE INDEX IF NOT EXISTS deliveries_due_idx ON deliveries(next_attempt_at) WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint text NOT NULL UNIQUE,
  p256dh text NOT NULL,
  auth text NOT NULL,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_ok_at timestamptz
);
CREATE INDEX IF NOT EXISTS push_user_idx ON push_subscriptions(user_id);

-- Finished daily / weekly / monthly reports. One per account, type and period.
CREATE TABLE IF NOT EXISTS reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES trading_accounts(id) ON DELETE CASCADE,
  period_type text NOT NULL CHECK (period_type IN ('daily','weekly','monthly')),
  period_start timestamptz NOT NULL,
  period_end timestamptz NOT NULL,
  tz text NOT NULL,
  data jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (account_id, period_type, period_start)
);
CREATE INDEX IF NOT EXISTS reports_user_idx ON reports(user_id, period_start DESC);

-- Equity and balance sampled from MT5 (at most every 10 minutes) for the equity curve.
CREATE TABLE IF NOT EXISTS equity_points (
  account_id uuid NOT NULL REFERENCES trading_accounts(id) ON DELETE CASCADE,
  ts timestamptz NOT NULL,
  balance numeric(18,2) NOT NULL,
  equity numeric(18,2) NOT NULL,
  PRIMARY KEY (account_id, ts)
);

-- Background job bookkeeping.
CREATE TABLE IF NOT EXISTS job_runs (
  name text PRIMARY KEY,
  last_run_at timestamptz,
  last_ok_at timestamptz,
  last_error text
);
