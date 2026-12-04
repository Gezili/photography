import path from "node:path";

const MAX_SOURCE_BYTES = 20 * 1024 * 1024;
const VARIANT_WIDTHS = [640, 1600, 2560];
const CACHE_CONTROL = "public, max-age=31536000, immutable";
const ACCEPTED_FORMATS = new Set([
  "image/jpeg", "image/png", "image/gif", "image/webp", "image/heic", "image/tiff",
]);

class InvalidPhoto extends Error {}

const slugify = (value) => value.normalize("NFKD").replace(/[̀-ͯ]/g, "")
  .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "photo";
const hex = (bytes) => Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
const sha256 = async (data) => hex(await crypto.subtle.digest("SHA-256", data));

function base64(bytes) {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

/**
 * Keep only the image data of a WebP: the LQIP is inlined into every page, and the encoder
 * carries the original's EXIF/ICC metadata along (~20-40 KB for a 24 px image).
 */
function bareWebp(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (offset) => String.fromCharCode(...bytes.subarray(offset, offset + 4));
  if (bytes.length < 20 || tag(0) !== "RIFF" || tag(8) !== "WEBP") return bytes;
  let image;
  for (let offset = 12; offset + 8 <= bytes.length;) {
    const size = view.getUint32(offset + 4, true);
    const type = tag(offset);
    if (type === "ALPH" || type === "ANIM") return bytes; // Needs the extended format; keep as is.
    if (type === "VP8 " || type === "VP8L") image = bytes.subarray(offset, offset + 8 + size + (size & 1));
    offset += 8 + size + (size & 1);
  }
  if (!image) return bytes;
  const out = new Uint8Array(12 + image.length);
  out.set(bytes.subarray(0, 12));
  new DataView(out.buffer).setUint32(4, 4 + image.length, true);
  out.set(image, 12);
  return out;
}

/** R2 event notification → { key, deleted }, or null for anything else. */
function objectEvent(body) {
  const rawKey = body?.object?.key;
  if (typeof rawKey !== "string") return null;
  let key;
  try { key = decodeURIComponent(rawKey.replaceAll("+", "%20")); }
  catch { key = rawKey; }
  return { key, deleted: /delete|deletion/i.test(String(body.action ?? "")) };
}

function sourceIdentity(object, key) {
  const metadata = object.customMetadata ?? {};
  const candidate = String(metadata.sourceProvider ?? "r2").toLowerCase();
  const provider = /^[a-z0-9_-]{1,32}$/.test(candidate) ? candidate : "r2";
  const sourceId = String(metadata.sourceId ?? key).slice(0, 512);
  const revision = String(metadata.sourceRevision ?? object.etag ?? "").slice(0, 256);
  if (!revision) throw new InvalidPhoto("The source object has no revision identifier.");
  return { provider, sourceId, revision };
}

async function recordStatus(env, identity, key, status, error = null, photoId = null) {
  await env.DB.prepare(`
    INSERT INTO photo_ingest_sources
      (provider, source_id, source_revision, source_key, status, photo_id, error, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(provider, source_id, source_revision) DO UPDATE SET
      source_key = excluded.source_key,
      status = excluded.status,
      photo_id = COALESCE(excluded.photo_id, photo_ingest_sources.photo_id),
      error = excluded.error,
      updated_at = CURRENT_TIMESTAMP
  `).bind(identity.provider, identity.sourceId, identity.revision, key, status, photoId, error).run();
}

async function deleteMedia(env, changes, keyPrefix) {
  const prefix = `${keyPrefix}/`;
  let cursor;
  do {
    const page = await env.MEDIA.list({ prefix, cursor, limit: 1000 });
    if (page.objects.length) await env.MEDIA.delete(page.objects.map((object) => object.key));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  changes.mediaPrefixes.push(prefix);
}

async function processPhoto(env, changes, key, object) {
  const identity = sourceIdentity(object, key);
  const prior = await env.DB.prepare(`
    SELECT status FROM photo_ingest_sources
    WHERE provider = ? AND source_id = ? AND source_revision = ?
  `).bind(identity.provider, identity.sourceId, identity.revision).first();
  if (prior?.status === "ready") return;

  if (object.size > MAX_SOURCE_BYTES) throw new InvalidPhoto("Image is over the 20 MB server-processing limit.");
  if (!object.size) throw new InvalidPhoto("The source file is empty.");

  // One in-memory copy of the original, streamed (not copied) into each Images call. Holding
  // several copies of a 10 MB+ original exceeded the 128 MB Worker memory limit.
  const source = await object.blob();
  let info;
  try { info = await env.IMAGES.info(source.stream()); }
  catch { throw new InvalidPhoto("The file is not a supported raster image."); }
  if (!info.width || !info.height || !ACCEPTED_FORMATS.has(info.format)) {
    throw new InvalidPhoto("Use a JPEG, PNG, GIF, WebP, HEIC, or TIFF image.");
  }

  const filename = key.split("/").at(-1) || "photo";
  const baseName = filename.replace(/\.[^.]+$/, "");
  const existing = await env.DB.prepare(`
    SELECT photos.id, photos.slug, photos.key_prefix
    FROM photo_ingest_sources
    JOIN photos ON photos.id = photo_ingest_sources.photo_id
    WHERE photo_ingest_sources.provider = ? AND photo_ingest_sources.source_id = ?
    ORDER BY photo_ingest_sources.id DESC LIMIT 1
  `).bind(identity.provider, identity.sourceId).first();
  const sourceHash = await sha256(new TextEncoder().encode(`${identity.provider}:${identity.sourceId}`));
  const slug = existing?.slug ?? `${slugify(baseName)}-${sourceHash.slice(0, 12)}`;
  // The etag changes with the content, so a new revision gets a fresh, immutable key prefix.
  const keyPrefix = path.posix.join("photos", slug, (await sha256(new TextEncoder().encode(`${object.etag}:${object.size}`))).slice(0, 16));
  const fileMeta = { source: filename, sourceProvider: identity.provider, format: info.format };

  const render = async (input, width, quality) => {
    const output = await env.IMAGES.input(input.stream())
      .transform({ width: Math.min(width, info.width) })
      .output({ format: "image/webp", quality, anim: false });
    return output.response().blob();
  };
  // Only the largest size is rendered from the original; smaller sizes and the LQIP are
  // downscaled from the result above them, so the big original is streamed through just twice.
  let previous = source;
  for (const width of [...VARIANT_WIDTHS].sort((a, b) => b - a)) {
    const variant = await render(previous, width, 84);
    await env.MEDIA.put(path.posix.join(keyPrefix, `${width}w.webp`), variant, {
      httpMetadata: { contentType: "image/webp", cacheControl: CACHE_CONTROL },
    });
    previous = variant;
  }
  const lqip = base64(bareWebp(new Uint8Array(await (await render(previous, 24, 35)).arrayBuffer())));

  let photoId = existing?.id;
  if (photoId) {
    // New revision of a known photo: keep admin-edited metadata, refresh file-derived fields.
    await env.DB.prepare(`
      UPDATE photos SET key_prefix = ?, width = ?, height = ?, aspect_ratio = ?, lqip = ?,
        custom_meta = json_patch(custom_meta, ?)
      WHERE id = ?
    `).bind(keyPrefix, info.width, info.height, info.width / info.height, lqip, JSON.stringify(fileMeta), photoId).run();
    if (existing.key_prefix !== keyPrefix) await deleteMedia(env, changes, existing.key_prefix);
  } else {
    const title = baseName.replace(/[_-]+/g, " ").trim() || "Photograph";
    // MAX(order_priority) uses the photos_priority index (migration 0006).
    const inserted = await env.DB.prepare(`
      INSERT INTO photos
        (slug, key_prefix, width, height, aspect_ratio, lqip, order_priority, custom_meta, published)
      VALUES (?, ?, ?, ?, ?, ?, (SELECT COALESCE(MAX(order_priority) + 1, 0) FROM photos), ?, 1)
      ON CONFLICT(slug) DO UPDATE SET
        key_prefix = excluded.key_prefix, width = excluded.width, height = excluded.height,
        aspect_ratio = excluded.aspect_ratio, lqip = excluded.lqip, custom_meta = excluded.custom_meta,
        published = 1
      RETURNING id
    `).bind(slug, keyPrefix, info.width, info.height, info.width / info.height, lqip,
      JSON.stringify({ title, ...fileMeta })).first();
    photoId = inserted?.id;
    if (!photoId) throw new Error("Published photo record could not be read back from D1.");
  }

  await recordStatus(env, identity, key, "ready", null, photoId);
  // Point older revisions at the current key so deleting it removes the photo.
  // The source_key filter makes this a zero-row write in the usual single-revision case.
  await env.DB.prepare(`
    UPDATE photo_ingest_sources SET source_key = ?
    WHERE provider = ? AND source_id = ? AND source_key != ?
  `).bind(key, identity.provider, identity.sourceId, key).run();
  changes.site = true;
}

async function removePhoto(env, changes, key) {
  const linked = await env.DB.prepare(`
    SELECT DISTINCT photos.id, photos.key_prefix
    FROM photo_ingest_sources
    JOIN photos ON photos.id = photo_ingest_sources.photo_id
    WHERE photo_ingest_sources.source_key = ?
  `).bind(key).all();

  for (const photo of linked.results ?? []) {
    const otherSource = await env.DB.prepare(`
      SELECT 1 FROM photo_ingest_sources WHERE photo_id = ? AND source_key != ? LIMIT 1
    `).bind(photo.id, key).first();
    if (otherSource) continue;
    await deleteMedia(env, changes, photo.key_prefix);
    await env.DB.prepare("DELETE FROM photos WHERE id = ?").bind(photo.id).run();
    changes.site = true;
  }
  await env.DB.prepare("DELETE FROM photo_ingest_sources WHERE source_key = ?").bind(key).run();
}

/** Throws to have the message retried. */
async function handleMessage(env, changes, body) {
  const event = objectEvent(body);
  if (!event || !event.key.startsWith("incoming/")) return;
  if (event.key.endsWith("/")) {
    // R2 console folders are zero-byte marker objects, not photo uploads.
    await env.DB.prepare("DELETE FROM photo_ingest_sources WHERE source_key = ? AND status = 'failed'")
      .bind(event.key).run();
    return;
  }
  if (event.deleted) {
    // A later upload may have reused this key before the delete event was consumed.
    if (!(await env.INBOX.head(event.key))) await removePhoto(env, changes, event.key);
    return;
  }
  const object = await env.INBOX.get(event.key);
  if (!object) return;
  let identity;
  try {
    identity = sourceIdentity(object, event.key);
    await processPhoto(env, changes, event.key, object);
  } catch (error) {
    if (identity) {
      const message = error instanceof Error ? error.message.slice(0, 500) : "Image processing failed.";
      await recordStatus(env, identity, event.key, "failed", message);
    }
    if (!(error instanceof InvalidPhoto)) throw error;
  }
}

/** Messages that exhausted their retries: make them visible in the admin dashboard. */
async function handleDeadLetter(env, body) {
  const event = objectEvent(body);
  if (!event || event.deleted || event.key.endsWith("/")) return;
  const object = await env.INBOX.head(event.key);
  if (!object) return;
  const prior = await env.DB.prepare(`
    SELECT status FROM photo_ingest_sources WHERE source_key = ? AND source_revision = ?
  `).bind(event.key, object.customMetadata?.sourceRevision ?? object.etag).first();
  if (prior) return; // Already recorded as ready or failed with a specific error.
  await recordStatus(env, sourceIdentity(object, event.key), event.key, "failed",
    "Processing was interrupted several times (the worker likely ran out of memory). Upload it again; if it keeps failing, export it smaller.");
}

// Purge cached site pages (by hostname) and removed media (by URL prefix).
async function purgeCache(env, changes) {
  if (!env.CF_ZONE_ID || !env.CF_PURGE_TOKEN) return;
  const requests = [];
  if (changes.site) requests.push({ hosts: [env.SITE_HOST] });
  for (let i = 0; i < changes.mediaPrefixes.length; i += 30) {
    requests.push({ prefixes: changes.mediaPrefixes.slice(i, i + 30).map((prefix) => `${env.MEDIA_HOST}/${prefix}`) });
  }
  for (const body of requests) {
    try {
      const response = await fetch(`https://api.cloudflare.com/client/v4/zones/${env.CF_ZONE_ID}/purge_cache`, {
        method: "POST",
        headers: { Authorization: `Bearer ${env.CF_PURGE_TOKEN}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!response.ok) console.error("Cache purge failed", response.status, await response.text());
    } catch (error) {
      console.error("Cache purge failed", error);
    }
  }
}

export default {
  async fetch() {
    return new Response("Photo ingestion queue consumer", { status: 404 });
  },
  async queue(batch, env) {
    if (batch.queue.endsWith("-dead-letter")) {
      for (const message of batch.messages) {
        try { await handleDeadLetter(env, message.body); message.ack(); }
        catch (error) { console.error("Dead-letter handling failed", error); message.retry(); }
      }
      return;
    }
    const changes = { site: false, mediaPrefixes: [] };
    for (const message of batch.messages) {
      try {
        await handleMessage(env, changes, message.body);
        message.ack();
      } catch (error) {
        console.error("Photo ingestion failed", error);
        message.retry();
      }
    }
    await purgeCache(env, changes);
  },
};
