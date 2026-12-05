-- Trade journal: the member's own notes on every closed trade (bot, manual from phone or laptop, other EAs), keyed by MT5 position.
CREATE TABLE IF NOT EXISTS trade_journal (
  account_id  uuid NOT NULL REFERENCES trading_accounts(id) ON DELETE CASCADE,
  position_id text NOT NULL,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  setup       text,
  reason      text,
  emotion     text CHECK (emotion IS NULL OR emotion IN ('calm','confident','fear','greed','impatient','revenge','bored')),
  followed    boolean,
  rating      smallint CHECK (rating IS NULL OR rating BETWEEN 1 AND 5),
  lesson      text,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, position_id)
);
-- Resume by itself after an MT5 outage (the member's own choice per account; off unless turned on).
ALTER TABLE engine_settings ADD COLUMN IF NOT EXISTS auto_resume boolean NOT NULL DEFAULT false;
