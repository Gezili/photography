DELETE FROM galleries
WHERE slug IN ('urban', 'landscape')
  AND NOT EXISTS (SELECT 1 FROM photo_galleries WHERE gallery_id = galleries.id);

DELETE FROM collections
WHERE slug IN ('night-isolationism', 'iceland')
  AND NOT EXISTS (SELECT 1 FROM photo_collections WHERE collection_id = collections.id);
