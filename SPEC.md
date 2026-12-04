Read AGENTS.md and scaffold the initial project structure:
1. Create the three skills in `.agents/skills/` (`cloudflare-infra`, `media-ingest`, `astro-gallery-ui`) tailored to the rules in AGENTS.md.
2. Initialize Astro + TypeScript + Tailwind + `@astrojs/cloudflare` + Drizzle ORM (`drizzle-orm` + `drizzle-kit`).
3. Create `src/db/schema.ts` and initial SQL migration supporting galleries (e.g., Urban, Landscape), collections (e.g., Night Isolationism, Iceland), float priorities, `bg_color`, and extensible `metadata_definitions` + `custom_meta`.
4. Build `scripts/ingest.ts` using `sharp` to process a Windows folder of photos into `640w`, `1600w`, and `2560w` WebP variants + LQIP placeholders and populate local Wrangler D1 + R2.
5. Build the modular frontend:
   - `BaseGalleryLayout.astro` with inherited CSS theme tokens and top navigation columns for Galleries and Collections.
   - Justified non-grid gallery component that reflows smoothly on window resize without layout shift.
   - `<art-tile>` custom element with smooth 3D mouse-facing hover tilt and click-to-open full-screen lightbox using each photo's `bg_color`.
   - `/admin` dashboard (auto-enabled on localhost, Cloudflare Access guarded in prod) to reorder priorities and edit core + dynamic key/value metadata fields.
6. Create `infra/` Terraform configs for Cloudflare D1, R2 bucket + custom domain, Pages/Worker project, and Cloudflare Access policy for `/admin`.