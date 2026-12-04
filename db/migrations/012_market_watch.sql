-- Stage 1 of the final scope: Market Watch.
-- Every instrument the member's own broker account offers, as MT5 reports it through the read-only Chart Feed (1.2+).
-- Nothing here is invented: a symbol appears only after that account's MT5 has sent it.

CREATE TABLE IF NOT EXISTS market_symbols (
  account_id   uuid NOT NULL REFERENCES trading_accounts(id) ON DELETE CASCADE,
  symbol       text NOT NULL,                 -- the broker's exact name, suffix included (e.g. EURUSDm)
  description  text,
  path         text,                          -- MT5's own group path
  category     text NOT NULL DEFAULT 'other', -- forex_major, forex_minor, forex_exotic, metal, index, energy, crypto, stock, other
  base_ccy     text,
  profit_ccy   text,
  margin_ccy   text,
  digits       int,
  point        numeric,
  contract     numeric,
  tick_size    numeric,
  tick_value   numeric,
  vol_min      numeric,
  vol_max      numeric,
  vol_step     numeric,
  trade_mode   int,                           -- MT5 SYMBOL_TRADE_MODE: 0 disabled, 1 long only, 2 short only, 3 close only, 4 full
  in_watch     boolean NOT NULL DEFAULT false, -- shown in MT5's own Market Watch (receives quotes)
  updated_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, symbol)
);

CREATE TABLE IF NOT EXISTS market_quotes (
  account_id   uuid NOT NULL REFERENCES trading_accounts(id) ON DELETE CASCADE,
  symbol       text NOT NULL,
  bid          numeric,
  ask          numeric,
  day_open     numeric,
  day_high     numeric,
  day_low      numeric,
  tick_at      timestamptz,                   -- MT5's own tick time, converted to UTC
  in_session   boolean,                       -- inside the broker's trading session right now (MT5 session table)
  received_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, symbol)
);

CREATE TABLE IF NOT EXISTS market_favourites (
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  account_id   uuid NOT NULL REFERENCES trading_accounts(id) ON DELETE CASCADE,
  symbol       text NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, account_id, symbol)
);
CREATE INDEX IF NOT EXISTS market_symbols_cat ON market_symbols (account_id, category);
