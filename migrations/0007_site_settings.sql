-- Editable site copy (home heading/description), keyed so more fields can be added without migrations.
CREATE TABLE IF NOT EXISTS site_settings (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL DEFAULT ''
);
INSERT OR IGNORE INTO site_settings (key, value) VALUES
  ('home_heading', 'Just a data nerd trying my hand at applied projective geometry.'),
  ('home_description', '');
