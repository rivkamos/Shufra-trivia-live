CREATE TABLE organizers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  -- NULL for an account that has no password (Google, once it is real).
  password_hash text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX organizers_email_unique ON organizers (lower(email));

CREATE TABLE sessions (
  -- SHA-256 of the cookie's token: a leaked table does not let anyone sign in.
  token_hash text PRIMARY KEY,
  organizer_id uuid NOT NULL REFERENCES organizers (id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sessions_organizer_id ON sessions (organizer_id);
CREATE INDEX sessions_expires_at ON sessions (expires_at);
