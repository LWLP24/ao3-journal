CREATE TABLE users (
  id uuid PRIMARY KEY,
  username text UNIQUE,
  password_hash text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE identities (
  provider text NOT NULL,
  issuer text NOT NULL,
  subject text NOT NULL,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (provider, issuer, subject)
);

CREATE TABLE sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_expiry ON sessions(expires_at);

CREATE TABLE oauth_attempts (
  state_hash text PRIMARY KEY,
  provider text NOT NULL,
  verifier text,
  nonce text,
  link_user_id uuid REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);

CREATE TABLE journal_revisions (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  reading_revision integer NOT NULL DEFAULT 0,
  writing_revision integer NOT NULL DEFAULT 0,
  theme text NOT NULL DEFAULT 'dark' CHECK (theme IN ('dark', 'light'))
);

CREATE TABLE reading_entries (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id text NOT NULL,
  position integer NOT NULL,
  data jsonb NOT NULL,
  PRIMARY KEY (user_id, id)
);
CREATE TABLE writing_entries (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id text NOT NULL,
  position integer NOT NULL,
  data jsonb NOT NULL,
  PRIMARY KEY (user_id, id)
);
CREATE TABLE goals (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('reading', 'writing')),
  year text NOT NULL,
  words integer NOT NULL CHECK (words BETWEEN 1 AND 1000000000),
  PRIMARY KEY (user_id, kind, year)
);
