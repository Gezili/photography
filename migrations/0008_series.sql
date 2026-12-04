-- Galleries and collections are merged into a single "series" taxonomy.
-- The old tables are copied, not dropped; they are no longer read and can be dropped later.
CREATE TABLE IF NOT EXISTS series (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  order_priority REAL NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS photo_series (
  photo_id INTEGER NOT NULL REFERENCES photos(id) ON DELETE CASCADE,
  series_id INTEGER NOT NULL REFERENCES series(id) ON DELETE CASCADE,
  PRIMARY KEY (photo_id, series_id)
);
CREATE INDEX IF NOT EXISTS photo_series_series ON photo_series(series_id);

-- Galleries first, then collections (a collection whose slug clashes with a gallery gets a suffix).
INSERT OR IGNORE INTO series (slug, title, description, order_priority)
  SELECT slug, title, description, order_priority FROM galleries;
INSERT OR IGNORE INTO series (slug, title, description, order_priority)
  SELECT CASE WHEN slug IN (SELECT slug FROM galleries) THEN slug || '-collection' ELSE slug END,
         title, description, order_priority + (SELECT COALESCE(MAX(order_priority), 0) + 1 FROM galleries)
  FROM collections;

INSERT OR IGNORE INTO photo_series (photo_id, series_id)
  SELECT pg.photo_id, s.id FROM photo_galleries pg
  JOIN galleries g ON g.id = pg.gallery_id
  JOIN series s ON s.slug = g.slug;
INSERT OR IGNORE INTO photo_series (photo_id, series_id)
  SELECT pc.photo_id, s.id FROM photo_collections pc
  JOIN collections c ON c.id = pc.collection_id
  JOIN series s ON s.slug = CASE WHEN c.slug IN (SELECT slug FROM galleries) THEN c.slug || '-collection' ELSE c.slug END;
