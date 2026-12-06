-- Shared trading schedule: TEMPOFX uses the same timetable as AF Trading Journal through a private link key.
CREATE TABLE IF NOT EXISTS schedule_links (
  user_id     uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  link_key    text NOT NULL,              -- afl_… key from AF Trading Journal (Settings → Schedule & alarms)
  key_hint    text NOT NULL,
  settings    jsonb,                      -- last copy of the shared schedule (the journal holds the master)
  updated_at  timestamptz,                -- when the schedule was last saved (in either app)
  updated_by  text,
  fetched_at  timestamptz,
  news_sent_at timestamptz,
  last_error  text,
  linked_at   timestamptz NOT NULL DEFAULT now()
);
-- Every schedule alarm TEMPOFX has pushed, so each is sent once.
CREATE TABLE IF NOT EXISTS schedule_alarm_log (
  user_id   uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  alarm_key text NOT NULL,
  due_at    timestamptz NOT NULL,
  sent_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, alarm_key)
);
CREATE TABLE IF NOT EXISTS schedule_snoozes (
  id      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title   text NOT NULL,
  body    text,
  due_at  timestamptz NOT NULL,
  sent_at timestamptz
);
