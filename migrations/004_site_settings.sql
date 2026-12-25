CREATE TABLE site_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  christmas_enabled boolean NOT NULL DEFAULT false
);

INSERT INTO site_settings DEFAULT VALUES;
