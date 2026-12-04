-- Gallery/collection pages filter link tables by gallery/collection; the composite
-- primary keys start with photo_id, so these lookups previously scanned the whole table.
CREATE INDEX IF NOT EXISTS photo_galleries_gallery ON photo_galleries(gallery_id);
CREATE INDEX IF NOT EXISTS photo_collections_collection_priority ON photo_collections(collection_id, collection_priority);

-- The ingest worker reads MAX(order_priority) for every new photo.
CREATE INDEX IF NOT EXISTS photos_priority ON photos(order_priority);

-- Every ingest status write paid for this index; the admin "needs attention" list
-- reads a tiny table and does not need it.
DROP INDEX IF EXISTS photo_ingest_sources_status_updated;
