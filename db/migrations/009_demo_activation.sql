-- Stage 4: demo activation safeguards. New columns only.
ALTER TABLE engine_settings ADD COLUMN IF NOT EXISTS trade_mode text;               -- what MT5 itself reports: 'demo' or 'real'
ALTER TABLE engine_settings ADD COLUMN IF NOT EXISTS trader_build text;             -- exact Trader build
ALTER TABLE engine_settings ADD COLUMN IF NOT EXISTS paused_reason text;            -- why the bot paused itself (restart, disconnection)
ALTER TABLE engine_settings ADD COLUMN IF NOT EXISTS reconcile_at timestamptz;      -- last Trader start (it sends its MT5 positions and deals)
ALTER TABLE engine_settings ADD COLUMN IF NOT EXISTS command_test boolean NOT NULL DEFAULT false; -- the pending close_all is a preflight test
ALTER TABLE engine_settings ADD COLUMN IF NOT EXISTS estop_test jsonb;               -- last emergency-stop channel test result
ALTER TABLE engine_settings ADD COLUMN IF NOT EXISTS forward_started_at timestamptz; -- first demo start of the current approved strategy
