-- Stage 5 of the final scope: prop-firm evaluation area and the subscription system (payments stay OFF).

-- Prop-firm accounts are separate trading accounts (their own MT5 login, server and broker), marked as such.
ALTER TABLE trading_accounts ADD COLUMN IF NOT EXISTS purpose text NOT NULL DEFAULT 'personal';
DO $$ BEGIN
  ALTER TABLE trading_accounts ADD CONSTRAINT trading_accounts_purpose_check CHECK (purpose IN ('personal','prop'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- One challenge per prop account. Every rule is entered by the member from the firm's own written rules: nothing is assumed.
CREATE TABLE IF NOT EXISTS prop_challenges (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id            uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  account_id         uuid NOT NULL UNIQUE REFERENCES trading_accounts(id) ON DELETE CASCADE,
  firm               text NOT NULL,
  program            text,
  phase              text NOT NULL DEFAULT 'Phase 1',
  account_size       numeric(14,2) NOT NULL CHECK (account_size > 0),
  start_balance      numeric(14,2) NOT NULL CHECK (start_balance > 0),
  started_on         date NOT NULL,
  daily_loss_pct     numeric(5,2) NOT NULL CHECK (daily_loss_pct > 0 AND daily_loss_pct <= 50),
  daily_loss_basis   text NOT NULL DEFAULT 'balance' CHECK (daily_loss_basis IN ('balance','equity')),
  max_dd_pct         numeric(5,2) NOT NULL CHECK (max_dd_pct > 0 AND max_dd_pct <= 50),
  max_dd_type        text NOT NULL DEFAULT 'static' CHECK (max_dd_type IN ('static','trailing')),
  profit_target_pct  numeric(5,2) CHECK (profit_target_pct IS NULL OR (profit_target_pct > 0 AND profit_target_pct <= 100)),
  min_trading_days   int CHECK (min_trading_days IS NULL OR min_trading_days BETWEEN 0 AND 365),
  news_restricted    boolean NOT NULL DEFAULT false,
  news_minutes       int NOT NULL DEFAULT 5 CHECK (news_minutes BETWEEN 0 AND 120),
  overnight_allowed  boolean NOT NULL DEFAULT true,
  weekend_allowed    boolean NOT NULL DEFAULT false,
  ea_allowed         text NOT NULL DEFAULT 'unknown' CHECK (ea_allowed IN ('yes','no','unknown')),
  ea_source          text,                 -- where the firm says so: link or quote from its written rules
  safety_buffer_pct  numeric(5,2) NOT NULL DEFAULT 20 CHECK (safety_buffer_pct BETWEEN 0 AND 80), -- the bot stops this far before a firm limit
  status             text NOT NULL DEFAULT 'active' CHECK (status IN ('active','passed','failed','ended')),
  status_note        text,
  peak_equity        numeric(14,2),
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);

-- Subscriptions. Plans and prices are set by the founder; payments stay OFF until the founder switches them on.
CREATE TABLE IF NOT EXISTS plans (
  id            text PRIMARY KEY,           -- free, pro, prop …
  name          text NOT NULL,
  description   text,
  features      jsonb NOT NULL DEFAULT '[]', -- feature keys this plan includes
  price_month   numeric(12,2),               -- in currency below; NULL = not sold monthly
  price_year    numeric(12,2),
  currency      text NOT NULL DEFAULT 'GHS',
  active        boolean NOT NULL DEFAULT true,
  sort          int NOT NULL DEFAULT 0,
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS subscriptions (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_id         text NOT NULL REFERENCES plans(id),
  period          text NOT NULL CHECK (period IN ('month','year','grant')),
  status          text NOT NULL CHECK (status IN ('pending','active','past_due','cancelled','expired')),
  current_start   timestamptz,
  current_end     timestamptz,
  cancel_at_end   boolean NOT NULL DEFAULT false,
  provider        text,                       -- paystack | founder_grant
  provider_ref    text,                       -- Paystack subscription / customer code
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS subscriptions_user ON subscriptions (user_id, created_at DESC);
CREATE TABLE IF NOT EXISTS payments (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subscription_id uuid REFERENCES subscriptions(id) ON DELETE SET NULL,
  provider        text NOT NULL DEFAULT 'paystack',
  reference       text NOT NULL UNIQUE,       -- TEMPOFX reference sent to Paystack
  amount          numeric(12,2) NOT NULL,
  currency        text NOT NULL,
  status          text NOT NULL CHECK (status IN ('initialized','success','failed','abandoned','refunded')),
  verified_at     timestamptz,                -- verified with Paystack's API by the server, never trusted from the browser
  raw             jsonb,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS payments_user ON payments (user_id, created_at DESC);

INSERT INTO plans (id, name, description, features, price_month, price_year, sort) VALUES
  ('free', 'Free', 'Learn and follow the market', '["academy","market_watch","charts","signals_only","community"]', NULL, NULL, 0),
  ('pro', 'Pro', 'Automated and manual-approval trading on your own MT5 accounts', '["academy","market_watch","charts","signals_only","community","manual","auto","reports","multi_account"]', NULL, NULL, 1),
  ('prop', 'Prop', 'Everything in Pro plus the prop-firm evaluation area', '["academy","market_watch","charts","signals_only","community","manual","auto","reports","multi_account","prop"]', NULL, NULL, 2)
ON CONFLICT (id) DO NOTHING;
