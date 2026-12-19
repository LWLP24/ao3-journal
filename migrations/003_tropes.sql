CREATE TABLE custom_tropes (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  PRIMARY KEY (user_id, name)
);

CREATE UNIQUE INDEX custom_tropes_user_name_lower
  ON custom_tropes (user_id, lower(name));
