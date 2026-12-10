CREATE TABLE organizers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Stored trimmed and lower-cased: one address is one account.
  email text NOT NULL UNIQUE CHECK (email = lower(btrim(email))),
  email_verified boolean NOT NULL DEFAULT false,
  -- Google's permanent user id; null until the account signs in with Google.
  google_sub text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  -- SHA-256 of the cookie value, so a leaked table cannot be used to sign in.
  token_hash text PRIMARY KEY,
  organizer_id uuid NOT NULL REFERENCES organizers (id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
