\# AGENTS.md



\## Project Overview

Personal fine-arts photography portfolio built with \*\*Astro (SSR/Hybrid)\*\*, \*\*TypeScript\*\*, and \*\*Tailwind CSS\*\*, hosted on \*\*Cloudflare Pages\*\* (stay on Pages: zone cache rules sit in front of Pages Functions, whereas a Worker on a custom domain runs before the cache) with \*\*D1\*\* (metadata), \*\*R2\*\* (image derivatives), and \*\*Terraform\*\* (infrastructure).



\## Development Environment (Windows)

\- Host OS is \*\*Windows\*\*. Always normalize file paths with `path.posix` when generating R2 object keys or URLs so backslashes (`\\`) never enter storage keys.

\- There is no local dev environment (no `astro dev`, no local D1/R2). Work directly against the deployed site: build locally, deploy, and verify on production. Load the repo-local Node/Terraform first with `. .\\scripts\\use-local-node.ps1`.



\## Commands

\- `npm run build` — Typecheck (`astro check`) and build production bundle

\- `npm run deploy` — Build, deploy to Cloudflare Pages (`main` branch = production), and purge cached pages (never skip the purge: cached HTML points at the previous build's hashed assets)

\- `npm run purge` — Purge the edge-cached site pages only

\- `npm run db:migrate` — Apply the hand-written SQL migrations in `migrations/` to the production database (`--remote`); keep `src/db/schema.ts` in step

\- `terraform -chdir=infra plan` — Preview Cloudflare infrastructure changes



\## Architecture \& Free-Tier Invariants

1\. \*\*Zero Worker Overhead for Media:\*\* Images must be served directly from an R2 custom domain (`PUBLIC\_MEDIA\_BASE\_URL`) with `Cache-Control: public, max-age=31536000, immutable`. Never proxy image bytes through an Astro API route.

2\. \*\*Edge-Cached Pages:\*\* Public pages (`/`, `/series/\*`) load everything in one D1 batch (`loadPage` in `src/lib/queries.ts`), opt in with `markPublicCacheable` (`s-maxage`), and are cached by a zone Cache Rule until purged. Every content mutation (`/api/admin/\*` and the ingest worker) must call the hostname purge (`purgeSiteCache`). All other responses default to `private, no-store` via `src/middleware.ts`; never cache error renders or redirects.

3\. \*\*Zero Layout Shift (Zero-CLS):\*\* Every photo record stores `width`, `height`, `aspect\_ratio`, and `lqip` (base64 placeholder). Tile containers must reserve exact dimensions via CSS `aspect-ratio` before image bytes load.

4\. \*\*Database Schema Discipline:\*\*

&#x20;  - Core table `photos`: `id`, `slug`, `key\_prefix`, `width`, `height`, `aspect\_ratio`, `lqip`, `order\_priority` (`REAL`), `bg\_color`, `custom\_meta` (JSON text), `published`, `show\_on\_home` (off: published but only in its series).

&#x20;  - Many-to-many `series` (`photo\_series`); series pages order photos by `order\_priority`. Editable site copy (home heading/description) lives in `site\_settings`.

&#x20;  - Dynamic admin fields are driven by `metadata\_definitions` (`key`, `label`, `type`, `options\_json`) and stored in `photos.custom\_meta`.

5\. \*\*Admin Boundary:\*\* All `/admin` pages and `/api/admin/\*` endpoints always require a verified `Cf-Access-Jwt-Assertion` header. There is no development bypass.



\## Frontend Conventions

\- \*\*Styling Inheritance:\*\* All pages extend `src/layouts/BaseGalleryLayout.astro`, which defines root CSS tokens (`--bg-canvas`, `--fg-primary`, `--bg-lightbox`, `--tile-radius`). Override tokens per view rather than duplicating utility classes.

\- \*\*Visual Direction:\*\* Minimalist fine-arts gallery. Default gallery canvas is crisp gallery white (`#FAFAFA`) with high-contrast black typography; the full-screen lightbox defaults to white-on-black (`#0A0A0A`) unless overridden by the photo's `bg\_color`.

\- \*\*Interactive Islands:\*\* Keep client JS minimal. Gallery packing, `<art-tile>` tilt and the lightbox are small framework-agnostic TypeScript modules (`src/scripts/`) that use `requestAnimationFrame` and respect `prefers-reduced-motion`.



\## Skills

Load specialized instructions from `.agents/skills/` before working in these domains:

\- `cloudflare-infra` — Terraform (`infra/`), Wrangler config, D1 migrations, R2 CORS/cache rules, Cloudflare Access.

\- `media-ingest` — Production photo pipeline (R2 `photography-inbox` → queue → `infra/ingest-worker.js`), multi-width WebP generation, LQIP creation.

\- `astro-gallery-ui` — Gallery layout, `<art-tile>`, lightbox, header/footer and link previews, and the admin UI.

