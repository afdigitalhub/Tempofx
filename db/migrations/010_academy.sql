-- Stage: TEMPOFX Trading Academy. New tables only; nothing existing changes.
-- Each row belongs to one member (user_id from the signed-in session; routes never accept a user id).

CREATE TABLE IF NOT EXISTS academy_progress (
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lesson_id       text NOT NULL CHECK (lesson_id ~ '^m(0[1-9]|1[0-2])-l[1-9]$'),
  lesson_version  integer NOT NULL,
  started_at      timestamptz NOT NULL DEFAULT now(),
  completed_at    timestamptz,
  practice_correct integer,
  practice_total  integer,
  updated_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, lesson_id)
);

-- Demo knowledge test and live risk test attempts (used from Academy stage 4).
CREATE TABLE IF NOT EXISTS academy_attempts (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind          text NOT NULL CHECK (kind IN ('demo','live')),
  bank_version  integer NOT NULL,
  questions     jsonb NOT NULL,      -- the exact questions and option order shown
  answers       jsonb,
  correct       integer,
  total         integer NOT NULL,
  pass_mark     integer NOT NULL,    -- percent
  passed        boolean,
  started_at    timestamptz NOT NULL DEFAULT now(),
  submitted_at  timestamptz,
  expires_at    timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS academy_attempts_user_idx ON academy_attempts(user_id, kind, started_at DESC);

-- Disclosures and authorisations a member accepted (risk disclosure first; more kinds later).
CREATE TABLE IF NOT EXISTS consents (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  account_id    uuid REFERENCES trading_accounts(id) ON DELETE SET NULL,
  kind          text NOT NULL,
  version       text NOT NULL,
  text_sha256   text NOT NULL,
  accepted_at   timestamptz NOT NULL DEFAULT now(),
  ip            text,
  user_agent    text,
  withdrawn_at  timestamptz
);
CREATE INDEX IF NOT EXISTS consents_user_idx ON consents(user_id, kind, accepted_at DESC);
