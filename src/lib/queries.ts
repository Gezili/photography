import { drizzle } from "drizzle-orm/d1";
import { and, asc, eq } from "drizzle-orm";
import { photos, photoSeries, series, siteSettings, SITE_SETTING_KEYS, type SiteSettings } from "@/db/schema";

export function getDb(env: Env) {
  return drizzle(env.DB);
}

/** Settings rows as an object; missing keys read as empty strings. */
export function toSiteSettings(rows: { key: string; value: string }[]): SiteSettings {
  const settings = Object.fromEntries(SITE_SETTING_KEYS.map((key) => [key, ""])) as SiteSettings;
  for (const row of rows) if (row.key in settings) settings[row.key as keyof SiteSettings] = row.value;
  return settings;
}

/** What a public page renders when D1 is unavailable (never edge-cached). */
export const emptyPage = () => ({ series: [] as NavItem[], photos: [] as PublicPhoto[], settings: toSiteSettings([]) });

export type NavItem = { slug: string; title: string; description: string };

const photoColumns = {
  id: photos.id,
  slug: photos.slug,
  keyPrefix: photos.keyPrefix,
  width: photos.width,
  height: photos.height,
  aspectRatio: photos.aspectRatio,
  lqip: photos.lqip,
  bgColor: photos.bgColor,
  customMeta: photos.customMeta,
};
export type PublicPhoto = { [K in keyof typeof photoColumns]: (typeof photos.$inferSelect)[K] };

/**
 * Everything a public page needs, fetched in a single D1 round trip:
 * the series navigation, site copy, and the page's published photos (optionally one series).
 */
export async function loadPage(env: Env, seriesSlug?: string) {
  const db = getDb(env);
  const photoQuery = seriesSlug
    ? db.select(photoColumns).from(photos)
      .innerJoin(photoSeries, eq(photoSeries.photoId, photos.id))
      .innerJoin(series, eq(series.id, photoSeries.seriesId))
      .where(and(eq(series.slug, seriesSlug), eq(photos.published, true)))
      .orderBy(asc(photos.orderPriority))
    : db.select(photoColumns).from(photos).where(and(eq(photos.published, true), eq(photos.showOnHome, true))).orderBy(asc(photos.orderPriority));
  const [seriesRows, photoRows, settingRows] = await db.batch([
    db.select({ slug: series.slug, title: series.title, description: series.description }).from(series).orderBy(asc(series.orderPriority)),
    photoQuery,
    db.select().from(siteSettings),
  ]);
  return { series: seriesRows as NavItem[], photos: photoRows as PublicPhoto[], settings: toSiteSettings(settingRows) };
}
