# Cloudflare infrastructure

Use this skill when changing `infra/`, `wrangler.jsonc`, D1 migrations, cache rules, or Cloudflare Access.

## Ownership
- `wrangler.jsonc` owns the Pages deployment (D1 binding, vars, compatibility date). Terraform does not manage the Pages project (`removed` block; read-only data source); don't add it back.
- Terraform owns D1, R2 buckets and the media domain, queues, the ingest Worker, DNS, Access, cache and rate-limit rules, tiered cache and the cache-purge token.
- The site binds only `DB`. The ingest Worker binds `DB`, `INBOX`, `MEDIA`, `IMAGES`. Sessions are off (`session.driver = "null"`); there is no KV.

## Caching
- Media: served straight from the R2 custom domain with `public, max-age=31536000, immutable`; never proxied through Astro.
- Pages: `/` and `/series/*` send `s-maxage` (`markPublicCacheable`) and are cached by the `cache_public_pages` rule until purged. Every content mutation calls `purgeSiteCache` (site hostname only, never media). Everything else is `private, no-store` (`src/middleware.ts`).
- Every deploy ends with a purge (`npm run deploy`): cached HTML points at the previous build's hashed assets. It purges twice, 30 s apart, because the edge can re-cache the old build's HTML while the deploy propagates. Pages can briefly 404 new assets for a few seconds after a deploy; that is propagation, and the 404 is not cached.
- Change a cache rule only after the code sending the matching headers is live.

## D1
- Migrations in `migrations/` are hand-written SQL, numbered in order; there is no drizzle-kit journal, so don't generate them. Keep `src/db/schema.ts` in step by hand. Apply with `npm run db:migrate`.
- Write migrations to be safe for the code already deployed (additive first, deploy, then drop). D1 Time Travel can restore to a bookmark taken before risky changes.

## Terraform
- `terraform -chdir=infra plan "-out=x.tfplan"` (quote `-out=` in PowerShell), review it, then `apply x.tfplan`. Two in-place updates (D1 database, R2 event notification) always appear from computed attributes and are harmless.
- Never read or print `terraform.tfvars` secrets or state.

## Admin boundary
- `/admin` and `/api/admin/*` always verify the `Cf-Access-Jwt-Assertion` (`src/lib/access.ts`, via `readAdminJson` in `src/lib/api.ts`). There is no bypass.

## Testing changes
- There is no local dev environment. Preview: `wrangler pages deploy dist --project-name photography-portfolio --branch design-preview` → `design-preview.photography-portfolio-7yq.pages.dev` (uncached, same production D1; admin returns 401 there). The alias can serve the previous build for a short while after a deploy.
