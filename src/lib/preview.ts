import type { PublicPhoto } from "@/lib/queries";
import { mediaUrl } from "@/lib/media";

/** Link-preview (Open Graph) image for a page: its first photo at the 1600w derivative. */
export function previewImage(photo: PublicPhoto | undefined, mediaBaseUrl: string) {
  if (!photo) return undefined;
  const width = Math.min(1600, photo.width);
  return {
    url: mediaUrl(mediaBaseUrl, photo.keyPrefix, 1600),
    width,
    height: Math.round(width / photo.aspectRatio),
  };
}

/** Plain one-line text for meta descriptions (link previews show ~160 characters). */
export function previewText(...candidates: string[]) {
  const text = candidates.map((value) => value.replace(/\s+/g, " ").trim()).find(Boolean) ?? "";
  return text.length > 200 ? `${text.slice(0, 197).trimEnd()}…` : text;
}
