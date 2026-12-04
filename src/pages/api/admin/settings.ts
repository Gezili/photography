import type { APIRoute } from "astro";
import { sql } from "drizzle-orm";
import { siteSettings, SITE_SETTING_KEYS } from "@/db/schema";
import { getDb } from "@/lib/queries";
import { purgeSiteCache } from "@/lib/edge-cache";
import { noContent, readAdminJson, text } from "@/lib/api";

/** PATCH { home_heading?, home_description? }: upserts the given site copy and purges cached pages. */
export const PATCH: APIRoute = async (context) => {
  const parsed = await readAdminJson(context);
  if (parsed instanceof Response) return parsed;
  const { env, body } = parsed;
  const values: { key: string; value: string }[] = [];
  for (const key of SITE_SETTING_KEYS) {
    const value = body[key];
    if (value === undefined) continue;
    if (typeof value !== "string" || value.length > 3000) return text(`${key} must be a string of at most 3000 characters`, 400);
    values.push({ key, value: value.trim() });
  }
  if (!values.length) return text("Nothing to update", 400);
  try {
    await getDb(env).insert(siteSettings).values(values)
      .onConflictDoUpdate({ target: siteSettings.key, set: { value: sql`excluded.value` } });
    await purgeSiteCache(env);
    return noContent();
  } catch {
    return text("Unable to save site settings", 500);
  }
};
