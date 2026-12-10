CREATE TABLE participant_lists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organizer_id uuid NOT NULL REFERENCES organizers (id) ON DELETE CASCADE,
  name text NOT NULL,
  -- Creation order, which is the order lists are shown in.
  position bigint GENERATED ALWAYS AS IDENTITY
);
CREATE INDEX participant_lists_organizer_id ON participant_lists (organizer_id);

CREATE TABLE list_participants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  list_id uuid NOT NULL REFERENCES participant_lists (id) ON DELETE CASCADE,
  name text NOT NULL,
  -- Normalized E.164 only (normalizePhone), so uniqueness holds whatever format was typed.
  phone text NOT NULL CHECK (phone ~ '^\+[1-9][0-9]{7,14}$'),
  position bigint GENERATED ALWAYS AS IDENTITY,
  UNIQUE (list_id, phone)
);
