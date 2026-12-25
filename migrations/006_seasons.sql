ALTER TABLE site_settings ADD COLUMN season_mode text NOT NULL DEFAULT 'off'
  CHECK (season_mode IN ('off', 'auto', 'spring', 'summer', 'autumn', 'winter'));

UPDATE site_settings SET season_mode = 'winter' WHERE christmas_enabled;
