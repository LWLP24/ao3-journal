ALTER TABLE users ADD COLUMN email text;
ALTER TABLE users ADD COLUMN email_verified boolean NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN active boolean NOT NULL DEFAULT true;
CREATE UNIQUE INDEX users_email_unique ON users (email) WHERE email IS NOT NULL;

CREATE TABLE registration_requests (
  id_hash text PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('local', 'social')),
  email text,
  confirmation_hash text,
  provider text,
  subject text,
  expires_at timestamptz NOT NULL,
  confirmed_at timestamptz
);
CREATE INDEX registration_requests_expiry ON registration_requests(expires_at);
CREATE UNIQUE INDEX registration_confirmation_unique ON registration_requests(confirmation_hash) WHERE confirmation_hash IS NOT NULL;
