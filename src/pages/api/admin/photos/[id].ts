import type { APIRoute } from "astro";
import { eq, inArray } from "drizzle-orm";
import { photos, series } from "@/db/schema";
import { getDb } from "@/lib/queries";
import { purgeSiteCache } from "@/lib/edge-cache";
import { isPositiveId, noContent, readAdminJson, text } from "@/lib/api";

/** PATCH any of { orderPriority, bgColor, published, showOnHome, customMeta, series } for one photo. */
export const PATCH: APIRoute = async (context) => {
  const id = Number(context.params.id);
  if (!isPositiveId(id)) return text("Invalid photo ID", 400);
  const parsed = await readAdminJson(context);
  if (parsed instanceof Response) return parsed;
  const { env, body } = parsed;

  const update: Partial<typeof photos.$inferInsert> = {};
  if ("orderPriority" in body) {
    if (typeof body.orderPriority !== "number" || !Number.isFinite(body.orderPriority)) return text("orderPriority must be a finite number", 400);
    update.orderPriority = body.orderPriority;
  }
  if ("bgColor" in body) {
    if (typeof body.bgColor !== "string" || !/^#[\da-f]{6}$/i.test(body.bgColor)) return text("bgColor must be a six digit hex color", 400);
    update.bgColor = body.bgColor;
  }
  if ("published" in body) {
    if (typeof body.published !== "boolean") return text("published must be boolean", 400);
    update.published = body.published;
  }
  if ("showOnHome" in body) {
    if (typeof body.showOnHome !== "boolean") return text("showOnHome must be boolean", 400);
    update.showOnHome = body.showOnHome;
  }
  if ("customMeta" in body) {
    if (!body.customMeta || typeof body.customMeta !== "object" || Array.isArray(body.customMeta)) return text("customMeta must be an object", 400);
    update.customMeta = JSON.stringify(body.customMeta);
  }
  let seriesIds: number[] | undefined;
  if ("series" in body) {
    if (!Array.isArray(body.series) || !body.series.every(isPositiveId)) return text("series must be an array of positive IDs", 400);
    seriesIds = [...new Set(body.series as number[])];
  }
  if (!Object.keys(update).length && seriesIds === undefined) return text("No supported fields provided", 400);

  try {
    const db = getDb(env);
    const [photo] = await db.select({ id: photos.id }).from(photos).where(eq(photos.id, id));
    if (!photo) return text("Photo not found", 404);
    if (seriesIds?.length) {
      const found = await db.select({ id: series.id }).from(series).where(inArray(series.id, seriesIds));
      if (found.length !== seriesIds.length) return text("Unknown series ID", 400);
    }
    if (Object.keys(update).length) await db.update(photos).set(update).where(eq(photos.id, id));
    if (seriesIds !== undefined) {
      await env.DB.batch([
        env.DB.prepare("DELETE FROM photo_series WHERE photo_id = ?").bind(id),
        ...seriesIds.map((seriesId) => env.DB.prepare("INSERT INTO photo_series (photo_id, series_id) VALUES (?, ?)").bind(id, seriesId)),
      ]);
    }
    await purgeSiteCache(env);
    return noContent();
  } catch {
    return text("Unable to update photo", 500);
  }
};
