# Photography portfolio

An Astro SSR portfolio on Cloudflare Pages, with D1 for metadata and R2 for directly served WebP images.

There is no local development environment: changes are built on this machine and deployed straight to the live site.

## Setup (Windows)

1. Install Node.js 20 or newer and Terraform 1.6 or newer for a fresh checkout. This checkout has local copies in ignored `.tools`; load them into the current PowerShell session with `. .\scripts\use-local-node.ps1`.
2. From this folder, run `npm install`.
3. Authenticate Wrangler once with `npx wrangler login`.

## Making changes

```powershell
. .\scripts\use-local-node.ps1
npm run deploy      # astro check + build, wrangler pages deploy (production), then purge cached pages
```

`npm run build` alone typechecks and builds without deploying. The final purge step matters: cached pages reference the previous build's hashed CSS/JS, which no longer exist after a deploy. `npm run purge` runs it on its own; it reads the token from `CF_PURGE_TOKEN` or, if unset, from `terraform -chdir=infra output -raw cache_purge_token`.

Schema changes: write the next numbered SQL file in `migrations/` by hand, update `src/db/schema.ts` to match, then `npm run db:migrate` to apply it to the production D1 database.

## Configuration ownership

- `wrangler.jsonc` owns the Pages deployment's runtime config (D1 binding, vars, compatibility date) and is applied on every deploy. Terraform does not manage the Pages project.
- Terraform (`infra/`) owns everything else: D1, R2 buckets and custom domain, queues, the ingest Worker, DNS, Access, cache/rate-limit rules, tiered cache, and the cache-purge token.
- `CF_PURGE_TOKEN` is a Pages secret. To rotate it, re-create the token with `terraform -chdir=infra apply -replace=cloudflare_account_token.cache_purge`, then set the new value with `terraform -chdir=infra output -raw cache_purge_token | npx wrangler pages secret put CF_PURGE_TOKEN --project-name photography-portfolio` (Terraform updates the ingest Worker itself).

## Caching

- Public pages (`/`, `/series/*`) are cached at the edge until content changes, so most visits never reach the Pages Function or D1. Admin saves, the ingest worker, and every deploy purge the `godzili.ca` hostname. All other responses are `private, no-store`.
- Photo derivatives on `media.godzili.ca` are content-hashed and cached at the edge for 30 days; the ingest worker deletes and purges a photo's files when it is replaced or removed. Smart Tiered Cache is on, so edge misses are usually served by another Cloudflare data center instead of R2.
- If the site ever looks stale, run `npm run purge` or purge the hostname in the dashboard (**Caching → Configuration → Custom Purge → Hostname**). The `*.pages.dev` URL is not cached.

## Admin

`/admin` and `/api/admin/*` always require Cloudflare Access. Every request is checked for a valid `Cf-Access-Jwt-Assertion` (signature, issuer, and audience) using `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD` from `wrangler.jsonc`. Series (and the home page heading/description) are edited in the admin dashboard; assign photos to series with the chips on each photo row. Old `/gallery/*` and `/collection/*` links 301 to `/series/*`.

Never commit `.dev.vars`, `.env`, Cloudflare credentials, or Terraform state.

## Cloudflare infrastructure

Terraform variables live in the ignored `infra/terraform.tfvars` file. Run `terraform -chdir=infra init` and `terraform -chdir=infra plan`, and apply only after reviewing the plan. Two in-place updates (`cloudflare_d1_database.metadata`, `cloudflare_r2_bucket_event_notification.photo_ingest`) always appear because of provider-computed attributes; they are harmless.

The ingest Worker has Workers Logs enabled: **Workers & Pages → photography-portfolio-photo-ingest → Logs** shows processing errors and failed cache purges.

## Adding photos

Upload originals in the Cloudflare dashboard under **R2 → photography-inbox**, with keys under `incoming/`. An R2 event queues each upload for the ingest Worker, which validates the image, creates 640w/1600w/2560w WebP files and an LQIP in the public `photography-media` bucket, publishes the D1 photo record, and purges cached pages. Small files usually appear within seconds.

- Re-uploading a changed file to the same key updates the existing photo: new derivatives replace the old ones, and titles/descriptions edited in admin are kept.
- Deleting a source object under `incoming/` removes the photo, its derivatives, and their cached copies. Keep your own backup of originals; the inbox is the only server-side copy.
- Invalid or unsupported files, files over 20 MB, and uploads that still fail after several retries (they reach the dead-letter queue) are listed in admin under **Uploads needing attention**. Upload them again; if one keeps failing, export it smaller.

A future Google Drive sync should copy originals into the same `incoming/` prefix and set `sourceProvider`, `sourceId`, and `sourceRevision` as R2 custom metadata. Stable provider identity lets a changed Drive file update its existing photo through the same pipeline.
