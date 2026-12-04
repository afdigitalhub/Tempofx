-- Live trading for members' own real accounts, only after the member's explicit, typed authorisation per account.
-- New key scope 'live_trade' (a demo key can never trade real money); engine mode 'live'; authorisation record.
ALTER TABLE bridge_tokens DROP CONSTRAINT IF EXISTS bridge_tokens_scope_check;
ALTER TABLE bridge_tokens ADD CONSTRAINT bridge_tokens_scope_check CHECK (scope IN ('read','trade','chart','live_trade'));
ALTER TABLE engine_settings DROP CONSTRAINT IF EXISTS engine_settings_mode_check;
ALTER TABLE engine_settings ADD CONSTRAINT engine_settings_mode_check CHECK (mode IN ('demo','live'));
ALTER TABLE engine_settings ADD COLUMN IF NOT EXISTS live_authorised_at timestamptz;
ALTER TABLE engine_settings ADD COLUMN IF NOT EXISTS live_auth_text text;
ALTER TABLE engine_settings ADD COLUMN IF NOT EXISTS live_withdrawn_at timestamptz;
ALTER TABLE engine_settings ADD COLUMN IF NOT EXISTS live_risk_pct numeric(4,2) NOT NULL DEFAULT 0.25 CHECK (live_risk_pct > 0 AND live_risk_pct <= 0.5);
