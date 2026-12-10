# Astro gallery UI

Use this skill for the public gallery, `<art-tile>`, the lightbox, the header/footer, and the admin UI.

## Structure
- Every page extends `src/layouts/BaseGalleryLayout.astro`: theme tokens (`--bg-canvas`, `--fg-primary`, `--fg-muted`, `--bg-lightbox`, `--tile-radius`, `--ease-out`, `--ease-soft`), the one-line header (wordmark + series links), the footer, link-preview meta (`description`/`image` props, built with `src/lib/preview.ts`), and the lightbox dialog.
- Public pages: `/` (heading/description from `site_settings`; published photos with `show_on_home`) and `/series/[slug]` (all published photos in the series). Both read everything from `loadPage` and fall back to `emptyPage()`.
- Build media URLs with `mediaUrl()` (`src/lib/media.ts`); never hand-write `…/640w.webp`.
- Client scripts are plain TypeScript in `src/scripts/`; shared motion settings (`reducedMotion`, `ms()`, `EASE_OUT`) live in `motion.ts`.

## Gallery
- Tiles reserve their aspect ratio before load (zero CLS). Placeholder: the LQIP blurred inside an SVG data URI (`JustifiedGallery.astro`). No CSS `filter` on tiles, no resting 3D transform, no `decoding="async"`: each made fast scrolling flash blank tiles.
- Justified rows (`justified-layout.ts`): the target height scales with gallery width (`width / rowAspect`, ≈ one landscape + one portrait per row on phones and laptops), capped at `maxTargetHeight` (wide monitors get 3–4 per row) and a fraction of the window height (`rowLimitsFor`). After layout each `<img>` gets `sizes` set to its tile width. Rows aim for that target height and break wherever the row lands closer to it. A row may stretch to `maxStretch` × target to fill the width; past that, and always for the last row, it keeps its height and is centred, unless it would still come within `snap` (10%) of the width, in which case it fills (near-misses read as ragged edges, especially single-photo rows on mobile). Never force a clearly short row to full width.
- The gallery is hidden (`.js .gallery`) until rows are packed, then fades in; photos fade in after `decode()`.
- Tilt: mouse only, ≤2.5°, rAF-batched; `.is-tilting` is added on hover and removed once eased flat.

## Lightbox
- Quiet motion only: the dialog fades in/out (Escape and click-out included); photos fade in once decoded; navigating slides the photo ~56px while cross-fading. Dragging (mouse or touch) follows the pointer.
- Controls: only a hairline × (faded while dragging); no on-screen arrows (they were distracting). Navigation is drag/swipe and the ← → keys. Opening focuses the dialog, not a button.
- `--bg-lightbox` is a registered `@property`, so the backdrop and caption gradient blend between photos. Page scroll is locked with scrollbar-width padding.
- No zoom cursors and no text caret; images are `draggable="false"`.

## Admin
- Compact one-line photo rows: drag handle, thumbnail, name, Published and Home toggles, backdrop swatch, series chips; secondary fields behind "Details".
- Reorder with the ⋮⋮ handle (or ↑/↓ on it). The drop saves only the moved photo's `order_priority` (midpoint of its neighbours), renumbering only when neighbours tie.
- Row Save buttons appear only on rows with unsaved edits; "Save changes" saves just those.
- Talk to `/api/admin/photos/[id]`, `/api/admin/series` and `/api/admin/settings` through `sendJson()`; button feedback goes through `runButton()`.

## Always
- Every transition has a `prefers-reduced-motion` fallback; JS waits go through `ms()` so they collapse to 0.
- Keyboard access for links, buttons and lightbox controls.
