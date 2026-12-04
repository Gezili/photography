# Media ingestion

Use this skill when changing the photo pipeline: `infra/ingest-worker.js` and its Terraform resources. There is no local ingestion script.

## Flow
Upload to the private R2 bucket `photography-inbox` under `incoming/` → R2 event → queue (one message per run) → ingest Worker → derivatives in the public `photography-media` bucket + a published `photos` row → hostname purge. Messages that exhaust retries go to the dead-letter queue, which the same Worker consumes to record a `failed` row shown in admin.

## Rules
- Derivatives: 640w, 1600w, 2560w WebP (never upscaled), immutable cache headers, under a key prefix hashed from the object etag, so files never change in place. R2 keys use POSIX separators only.
- Stay well under the 128 MB Worker memory limit: hold one copy of the original (`object.blob()`), stream it into Images calls, render only the largest width from the original and each smaller width and the LQIP from the size above it. Don't buffer extra copies.
- LQIP: 24 px WebP stripped to its bare `VP8`/`VP8L` chunk (`bareWebp`), because it is inlined into every page and the encoder keeps the original's EXIF/ICC data.
- Store width, height, aspect ratio and LQIP on the photo. Publish only once all derivatives exist.
- Source identity is (`provider`, source ID, revision) in `photo_ingest_sources`. A new revision keeps admin-edited `custom_meta` (`json_patch`, never overwrite) and deletes and purges its old key prefix. Deleting the source removes the photo, its files and their cached copies, but only if the key is still absent.
- Tolerate duplicate and delayed events. Reject unsupported or corrupt files and files over 20 MB with a visible error.
- Purge the site hostname whenever photos are added, replaced or removed. Never put source paths or credentials into metadata.
- A future Drive connector should copy originals into the same inbox with `sourceProvider` / `sourceId` / `sourceRevision` custom metadata.

## Debugging
- Ingest state: `SELECT * FROM photo_ingest_sources ORDER BY updated_at DESC` via `wrangler d1 execute photography --remote`.
- Live logs: run `wrangler tail photography-portfolio-photo-ingest --format json` from a directory outside the repo (inside it, Wrangler treats the project as Pages and refuses). Workers Logs are also in the dashboard.
- Re-uploading identical bytes is a no-op (same etag, already `ready`).
