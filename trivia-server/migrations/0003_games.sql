CREATE TABLE games (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Creation order, for listing.
  seq bigint GENERATED ALWAYS AS IDENTITY,
  owner_id uuid NOT NULL REFERENCES organizers (id) ON DELETE CASCADE,
  title text NOT NULL,
  game_number text NOT NULL,
  room_code text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX games_owner_id ON games (owner_id, seq);

CREATE TABLE questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES games (id) ON DELETE CASCADE,
  position integer NOT NULL CHECK (position >= 0),
  text text NOT NULL,
  options text[] NOT NULL CHECK (cardinality(options) BETWEEN 2 AND 4),
  correct_index smallint NOT NULL CHECK (correct_index >= 0),
  seconds smallint,
  -- A small raster data URL; cloud storage will replace it with a short URL.
  image_url text,
  video_url text,
  -- Deferred, so a reorder may pass through two questions at one position.
  UNIQUE (game_id, position) DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE bank_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seq bigint GENERATED ALWAYS AS IDENTITY,
  owner_id uuid NOT NULL REFERENCES organizers (id) ON DELETE CASCADE,
  -- The question's content without an id. jsonb has one text form per value.
  question jsonb NOT NULL
);
CREATE UNIQUE INDEX bank_questions_content ON bank_questions (owner_id, md5(question::text));
CREATE INDEX bank_questions_owner_id ON bank_questions (owner_id, seq);
