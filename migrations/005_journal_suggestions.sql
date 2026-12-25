CREATE TABLE journal_suggestions (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('fandom', 'ship')),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 160)
);

CREATE UNIQUE INDEX journal_suggestions_name ON journal_suggestions (user_id, kind, lower(name));

-- Seed the account's suggestions from all years, including writing sessions.
INSERT INTO journal_suggestions (user_id, kind, name)
SELECT user_id, kind, name FROM (
  SELECT user_id, 'fandom' AS kind, trim(data->>'fandom') AS name FROM reading_entries
  UNION ALL
  SELECT user_id, 'ship', trim(data->>'ship') FROM reading_entries
  UNION ALL
  SELECT user_id, 'fandom', trim(data->>'fandom') FROM writing_entries
) AS previous
WHERE char_length(name) BETWEEN 1 AND 160
ON CONFLICT DO NOTHING;
