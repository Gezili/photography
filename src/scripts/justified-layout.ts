export interface TileSize {
  index: number;
  width: number;
  height: number;
}

// Adjust these values to change gallery density without changing the packing logic.
export const GALLERY_LAYOUT = {
  /**
   * The target row height scales with the gallery width: `width / rowAspect`, so on phones and
   * laptops a row holds summed aspect ratios of about `rowAspect` (≈ one landscape + one portrait).
   * It stops growing at `maxTargetHeight`, so wider monitors fit more photos per row (3–4 at 2560px),
   * and never exceeds `viewportFraction` of the window height.
   */
  rowAspect: 2.2,
  maxTargetHeight: 600,
  minTargetHeight: 140,
  viewportFraction: 0.8,
  /**
   * A row may grow to `maxStretch` × target to fill the width (but never past `maxViewportFraction`
   * of the window height); beyond that (and always for the last row) it keeps its height and is
   * centred instead, so no photo is blown up just because of where it falls in the order.
   * A row that would still come within `snap` (fraction of the width) of filling is filled anyway:
   * a near-miss reads as misaligned edges, a clear gap reads as centred.
   */
  maxStretch: 1.3,
  maxViewportFraction: 0.92,
  snap: 0.1,
} as const;

export interface RowLimits {
  targetHeight: number;
  maxHeight: number;
  maxStretch: number;
  snap: number;
}

/** Row limits for a gallery of `containerWidth` in a window `viewportHeight` tall. */
export function rowLimitsFor(containerWidth: number, viewportHeight: number): RowLimits {
  const c = GALLERY_LAYOUT;
  const viewport = viewportHeight > 0 ? viewportHeight : Infinity;
  const targetHeight = Math.max(
    c.minTargetHeight,
    Math.min(c.maxTargetHeight, containerWidth / c.rowAspect, viewport * c.viewportFraction),
  );
  return {
    targetHeight,
    maxHeight: Math.max(targetHeight, viewport * c.maxViewportFraction),
    maxStretch: c.maxStretch,
    snap: c.snap,
  };
}

/** Pack photo aspect ratios into rows of similar height (justified, centred when a row can't fill). */
export function layoutJustifiedRows(ratios: number[], containerWidth: number, gap: number, limits: RowLimits): TileSize[][] {
  if (!ratios.length || containerWidth <= 0) return [];
  const safeRatios = ratios.map((ratio) => Number.isFinite(ratio) && ratio > 0 ? ratio : 1);
  const { targetHeight } = limits;
  // Height at which a row of `count` tiles with summed ratio `sum` exactly fills the width.
  const fitHeight = (sum: number, count: number) => (containerWidth - (count - 1) * gap) / sum;
  // How far a height is from the target, symmetric for too tall vs too short.
  const miss = (height: number) => Math.abs(Math.log(height / targetHeight));

  const rows: number[][] = [];
  let row: number[] = [];
  let sum = 0;
  safeRatios.forEach((ratio, index) => {
    if (row.length && fitHeight(sum + ratio, row.length + 1) < targetHeight) {
      // Adding this photo pushes the row below target height: break wherever the
      // row ends up closer to the target, before this photo or after it.
      if (miss(fitHeight(sum, row.length)) <= miss(fitHeight(sum + ratio, row.length + 1))) {
        rows.push(row);
        row = [];
        sum = 0;
      } else {
        row.push(index);
        rows.push(row);
        row = [];
        sum = 0;
        return;
      }
    }
    row.push(index);
    sum += ratio;
  });
  if (row.length) rows.push(row);

  return rows.map((indices, rowIndex) => {
    const rowSum = indices.reduce((total, index) => total + safeRatios[index]!, 0);
    const fit = fitHeight(rowSum, indices.length);
    const isLast = rowIndex === rows.length - 1;
    const availableWidth = containerWidth - (indices.length - 1) * gap;
    const capped = Math.min(fit, targetHeight * (isLast ? 1 : limits.maxStretch), limits.maxHeight);
    const nearlyFills = rowSum * capped >= availableWidth - containerWidth * limits.snap;
    const height = nearlyFills ? fit : capped;
    const fills = height === fit;
    let usedWidth = 0;
    return indices.map((index, position) => {
      // In a full-width row the last tile absorbs rounding so the row is exactly flush.
      const width = fills && position === indices.length - 1 ? availableWidth - usedWidth : safeRatios[index]! * height;
      usedWidth += width;
      return { index, width, height };
    });
  });
}
