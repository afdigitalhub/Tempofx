-- Profile photos stored in the database (persistent; Render's own disk is temporary) and server-controlled verification.
CREATE TABLE IF NOT EXISTS user_photos (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  mime text NOT NULL CHECK (mime IN ('image/jpeg','image/png','image/webp')),
  data bytea NOT NULL,
  sha256 text NOT NULL,
  width integer NOT NULL,
  height integer NOT NULL,
  bytes integer NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Verification is granted only by the founder through the admin centre; founders and admins are verified by role.
ALTER TABLE users ADD COLUMN IF NOT EXISTS verified_at timestamptz;
ALTER TABLE users ADD COLUMN IF NOT EXISTS verified_by uuid REFERENCES users(id) ON DELETE SET NULL;
