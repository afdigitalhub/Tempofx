-- Stage 4 of the final scope: more instruments for the bot, each validated on its own.
-- An instrument moves through: not_tested → history (broker M5 history collected) → backtested → approved (passed the
-- written acceptance criteria and the founder typed APPROVE <SYMBOL>) → enabled for demo validation; the founder/admin can
-- disable any instrument at any time. EURUSD keeps its existing approval and forward test unchanged.

CREATE TABLE IF NOT EXISTS instruments (
  symbol        text PRIMARY KEY,                 -- root without the broker suffix: EURUSD, GBPUSD, XAUUSD …
  name          text,
  category      text,
  strategy      text NOT NULL DEFAULT 'MTF v2',
  status        text NOT NULL DEFAULT 'not_tested' CHECK (status IN ('not_tested','history','backtested','approved','enabled','disabled')),
  backtest_id   uuid REFERENCES backtests(id) ON DELETE SET NULL,
  criteria      jsonb,                            -- acceptance checks of the approving backtest, pass/fail each
  approved_by   uuid REFERENCES users(id) ON DELETE SET NULL,
  approved_at   timestamptz,
  enabled_at    timestamptz,
  disabled_at   timestamptz,
  notes         text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

-- Broker history wanted for research: a TEMPOFX Trader attached to that instrument's chart uploads it (it never trades it).
CREATE TABLE IF NOT EXISTS research_feeds (
  account_id    uuid NOT NULL REFERENCES trading_accounts(id) ON DELETE CASCADE,
  symbol        text NOT NULL,                    -- root
  months        int NOT NULL CHECK (months BETWEEN 1 AND 24),
  requested_at  timestamptz NOT NULL DEFAULT now(),
  done_at       timestamptz,
  last_seen_at  timestamptz,
  PRIMARY KEY (account_id, symbol)
);

-- EURUSD: the existing approved MTF v2 (backtest and demo forward test are not touched)
INSERT INTO instruments (symbol, name, category, status, backtest_id, approved_at, enabled_at, notes)
SELECT 'EURUSD', 'Euro vs US Dollar', 'forex_major', 'enabled', e.approved_backtest_id, e.approved_at, coalesce(e.forward_started_at, e.approved_at),
       'Approved MTF v2 (founder). Demo forward test running.'
FROM engine_settings e JOIN users u ON u.id = e.user_id
WHERE u.role = 'founder' AND e.params->>'engine' = 'v2' AND e.approved_backtest_id IS NOT NULL
ORDER BY e.approved_at DESC LIMIT 1
ON CONFLICT (symbol) DO NOTHING;
INSERT INTO instruments (symbol, name, category, status, notes) VALUES ('EURUSD', 'Euro vs US Dollar', 'forex_major', 'not_tested', NULL) ON CONFLICT (symbol) DO NOTHING;
