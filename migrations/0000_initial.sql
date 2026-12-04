PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS photos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  key_prefix TEXT NOT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  aspect_ratio REAL NOT NULL,
  lqip TEXT NOT NULL,
  order_priority REAL NOT NULL DEFAULT 0,
  bg_color TEXT NOT NULL DEFAULT '#0A0A0A',
  custom_meta TEXT NOT NULL DEFAULT '{}',
  published INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS photos_published_priority ON photos(published, order_priority);

CREATE TABLE IF NOT EXISTS galleries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  order_priority REAL NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS photo_galleries (
  photo_id INTEGER NOT NULL REFERENCES photos(id) ON DELETE CASCADE,
  gallery_id INTEGER NOT NULL REFERENCES galleries(id) ON DELETE CASCADE,
  PRIMARY KEY (photo_id, gallery_id)
);

CREATE TABLE IF NOT EXISTS collections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  order_priority REAL NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS photo_collections (
  photo_id INTEGER NOT NULL REFERENCES photos(id) ON DELETE CASCADE,
  collection_id INTEGER NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
  collection_priority REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (photo_id, collection_id)
);

CREATE TABLE IF NOT EXISTS metadata_definitions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'text' CHECK (type IN ('text', 'number', 'date', 'select', 'boolean')),
  options_json TEXT NOT NULL DEFAULT '[]'
);

