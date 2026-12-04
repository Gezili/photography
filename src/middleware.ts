import { defineMiddleware } from "astro:middleware";

// Only pages that explicitly opt in (markPublicCacheable) are edge-cached.
// Everything else — admin, API, redirects, error renders — must never be stored.
export const onRequest = defineMiddleware(async (_context, next) => {
  const response = await next();
  if (!response.headers.has("Cache-Control")) {
    try {
      response.headers.set("Cache-Control", "private, no-store");
    } catch {
      // Immutable headers (e.g. Response.redirect): copy into a mutable response.
      const copy = new Response(response.body, response);
      copy.headers.set("Cache-Control", "private, no-store");
      return copy;
    }
  }
  return response;
});
