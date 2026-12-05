-- Community: members' posts and replies, verified MT5 results shared from synced data, reports and moderation.
CREATE TABLE IF NOT EXISTS community_posts (
  id          bigserial PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  parent_id   bigint REFERENCES community_posts(id) ON DELETE CASCADE,
  topic       text NOT NULL DEFAULT 'general' CHECK (topic IN ('general','analysis','questions','results')),
  body        text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1200),
  result      jsonb,                              -- verified result snapshot, computed by TEMPOFX from MT5 history (never typed in)
  created_at  timestamptz NOT NULL DEFAULT now(),
  hidden_at   timestamptz,
  hidden_by   uuid REFERENCES users(id) ON DELETE SET NULL,
  hidden_reason text
);
CREATE INDEX IF NOT EXISTS community_posts_feed ON community_posts (parent_id, created_at DESC) WHERE hidden_at IS NULL;
CREATE TABLE IF NOT EXISTS community_reports (
  post_id    bigint NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason     text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);
