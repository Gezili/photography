/** Derivative widths written by the ingest worker (infra/ingest-worker.js). */
export const MEDIA_WIDTHS = [640, 1600, 2560] as const;
export type MediaWidth = (typeof MEDIA_WIDTHS)[number];

/** Public URL of a photo derivative on the R2 media domain. */
export const mediaUrl = (mediaBaseUrl: string, keyPrefix: string, width: MediaWidth) =>
  `${mediaBaseUrl.replace(/\/$/, "")}/${keyPrefix}/${width}w.webp`;
