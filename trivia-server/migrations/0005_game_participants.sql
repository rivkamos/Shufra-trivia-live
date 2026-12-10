CREATE TABLE game_participants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES games (id) ON DELETE CASCADE,
  -- A copy: changing the list it came from does not change the game.
  name text NOT NULL,
  -- Normalized E.164 only (normalizePhone), so uniqueness holds whatever format was typed.
  phone text NOT NULL CHECK (phone ~ '^\+[1-9][0-9]{7,14}$'),
  position bigint GENERATED ALWAYS AS IDENTITY,
  UNIQUE (game_id, phone)
);
