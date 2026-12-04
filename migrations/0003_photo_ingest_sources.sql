PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS photo_ingest_sources (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  provider TEXT NOT NULL,
  source_id TEXT NOT NULL,
  source_revision TEXT NOT NULL,
  source_key TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('processing', 'ready', 'failed')),
  photo_id INTEGER REFERENCES photos(id) ON DELETE SET NULL,
  error TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS photo_ingest_sources_identity
  ON photo_ingest_sources(provider, source_id, source_revision);
CREATE INDEX IF NOT EXISTS photo_ingest_sources_status_updated
  ON photo_ingest_sources(status, updated_at);
CREATE INDEX IF NOT EXISTS photo_ingest_sources_photo
  ON photo_ingest_sources(photo_id);
