import { layoutJustifiedRows, rowLimitsFor } from "./justified-layout";
import { reducedMotion } from "./motion";

const gallery = document.querySelector<HTMLElement>(".gallery");
if (gallery) {
  const tiles = [...gallery.querySelectorAll<HTMLElement>("art-tile")];

  // Fade each photo in over its blurred placeholder once it has decoded.
  tiles.forEach((tile) => {
    const image = tile.querySelector<HTMLImageElement>("img");
    if (!image) return;
    const reveal = () => {
      void image.decode().catch(() => undefined).then(() => {
        if (image.naturalWidth) requestAnimationFrame(() => tile.classList.add("image-loaded"));
      });
    };
    if (image.complete && image.naturalWidth) reveal();
    else image.addEventListener("load", reveal, { once: true });
  });

  // Justified rows, recomputed only when the gallery width changes.
  let frame = 0;
  let lastWidth = 0;
  const layout = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const width = gallery.clientWidth;
      if (!width || width === lastWidth) return;
      lastWidth = width;
      const gap = Number.parseFloat(getComputedStyle(gallery).getPropertyValue("--tile-gap")) || 10;
      const rows = layoutJustifiedRows(
        tiles.map((tile) => Number(tile.style.getPropertyValue("--ratio"))),
        width,
        gap,
        rowLimitsFor(width, window.innerHeight),
      );
      const fragment = document.createDocumentFragment();
      rows.forEach((rowTiles) => {
        const row = document.createElement("div");
        row.className = "gallery-row";
        rowTiles.forEach(({ index, width: tileWidth, height }) => {
          const tile = tiles[index];
          if (!tile) return;
          tile.style.flex = "none";
          tile.style.width = `${tileWidth}px`;
          tile.style.height = `${height}px`;
          // Pick the srcset candidate for the tile's real width (the static `sizes` is only a fallback).
          const image = tile.querySelector("img");
          if (image) image.sizes = `${Math.ceil(tileWidth)}px`;
          row.appendChild(tile);
        });
        fragment.append(row);
      });
      gallery.replaceChildren(fragment);
      gallery.classList.add("is-ready");
    });
  };
  layout();
  new ResizeObserver(layout).observe(gallery);

  // Gentle pointer tilt (mouse only), batched to one style write per frame.
  const MAX_TILT = 2.5; // degrees
  tiles.forEach((tile) => {
    let tiltFrame = 0;
    tile.addEventListener("pointermove", (event) => {
      if (event.pointerType !== "mouse" || reducedMotion.matches) return;
      const { clientX, clientY } = event;
      cancelAnimationFrame(tiltFrame);
      tiltFrame = requestAnimationFrame(() => {
        const rect = tile.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        tile.classList.add("is-tilting");
        const x = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
        const y = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
        tile.style.setProperty("--rx", `${((0.5 - y) * MAX_TILT).toFixed(2)}deg`);
        tile.style.setProperty("--ry", `${((x - 0.5) * MAX_TILT).toFixed(2)}deg`);
      });
    });
    tile.addEventListener("pointerleave", () => {
      cancelAnimationFrame(tiltFrame);
      tile.style.removeProperty("--rx");
      tile.style.removeProperty("--ry");
    });
    // Once eased back to flat, drop the 3D transform so the tile stops being its own layer.
    tile.addEventListener("transitionend", (event) => {
      if (event.target === tile && !tile.style.getPropertyValue("--rx")) tile.classList.remove("is-tilting");
    });
  });
}
