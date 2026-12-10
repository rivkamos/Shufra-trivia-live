-- Google's permanent user id; null until the account signs in with Google.
ALTER TABLE organizers ADD COLUMN google_sub text UNIQUE;
-- Password sign-up does not verify the address yet, so only Google sets this.
ALTER TABLE organizers ADD COLUMN email_verified boolean NOT NULL DEFAULT false;
