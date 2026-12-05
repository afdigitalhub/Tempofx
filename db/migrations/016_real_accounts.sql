-- Members' real MT5 accounts (read-only connection): pending orders and the broker name.
-- Nothing here changes existing rows except giving real accounts the safe trading mode (Signals only).

-- Pending orders reported by the read-only Bridge 1.1+ (limit and stop orders waiting in MT5).
CREATE TABLE IF NOT EXISTS account_orders (
  account_id    uuid NOT NULL REFERENCES trading_accounts(id) ON DELETE CASCADE,
  ticket        bigint NOT NULL,
  symbol        text NOT NULL,
  type          text NOT NULL,
  volume        numeric NOT NULL,
  price_open    numeric NOT NULL,
  sl            numeric,
  tp            numeric,
  price_current numeric,
  placed_at     timestamptz,
  expires_at    timestamptz,
  magic         bigint NOT NULL DEFAULT 0,
  comment       text,
  PRIMARY KEY (account_id, ticket)
);
-- When the Bridge last reported pending orders (NULL: this Bridge version does not report them).
ALTER TABLE account_snapshots ADD COLUMN IF NOT EXISTS orders_at timestamptz;

-- A real account can never place orders while TEMPOFX keeps real-money execution locked, so its mode is Signals only.
UPDATE engine_settings e SET exec_mode = 'signals' FROM trading_accounts a
  WHERE a.id = e.account_id AND a.account_type = 'Real' AND e.live_authorised_at IS NULL AND e.exec_mode <> 'signals';
