/**
 * Public pages are cached at Cloudflare's edge (see the cache rule in infra/main.tf)
 * and purged by hostname whenever content changes, so visitors almost never hit D1.
 */
const PUBLIC_CACHE_CONTROL = "public, max-age=0, s-maxage=2592000";

export function markPublicCacheable(headers: Headers) {
  // Browsers revalidate every time; the edge keeps the page until the next purge.
  headers.set("Cache-Control", PUBLIC_CACHE_CONTROL);
}

/** Purge every cached page on the site hostname (media hostname is untouched). */
export async function purgeSiteCache(env: Env) {
  if (!env.CF_ZONE_ID || !env.CF_PURGE_TOKEN || !env.SITE_HOST) return;
  try {
    const response = await fetch(`https://api.cloudflare.com/client/v4/zones/${env.CF_ZONE_ID}/purge_cache`, {
      method: "POST",
      headers: { Authorization: `Bearer ${env.CF_PURGE_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ hosts: [env.SITE_HOST] }),
    });
    if (!response.ok) console.error("Cache purge failed", response.status, await response.text());
  } catch (error) {
    console.error("Cache purge failed", error);
  }
}
