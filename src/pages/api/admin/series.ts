import type { APIContext, APIRoute } from "astro";
import { desc, eq } from "drizzle-orm";
import { series } from "@/db/schema";
import { getDb } from "@/lib/queries";
import { purgeSiteCache } from "@/lib/edge-cache";
import { isPositiveId, noContent, readAdminJson, text } from "@/lib/api";

// POST { title } creates a series, PATCH { id, description } edits one, DELETE { id } removes one.

const makeSlug = (title: string) =>
  title.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

async function parse(context: APIContext, needsId: boolean) {
  const parsed = await readAdminJson(context);
  if (parsed instanceof Response) return parsed;
  const { body } = parsed;
  if (needsId && !isPositiveId(body.id)) return text("id must be a positive integer", 400);
  if (body.description !== undefined && (typeof body.description !== "string" || body.description.length > 3000)) {
    return text("description must be a string of at most 3000 characters", 400);
  }
  return { ...parsed, id: body.id as number, description: (body.description as string | undefined)?.trim() };
}

export const POST: APIRoute = async (context) => {
  const parsed = await parse(context, false);
  if (parsed instanceof Response) return parsed;
  const { env, body, description = "" } = parsed;
  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (!title || title.length > 80) return text("title must contain between 1 and 80 characters", 400);
  const slug = makeSlug(title);
  if (!slug) return text("Name must include at least one letter or number", 400);
  try {
    const db = getDb(env);
    const [duplicate] = await db.select({ id: series.id }).from(series).where(eq(series.slug, slug));
    if (duplicate) return text("A series with that name already exists", 409);
    const [last] = await db.select({ orderPriority: series.orderPriority }).from(series).orderBy(desc(series.orderPriority)).limit(1);
    const [created] = await db.insert(series).values({ title, slug, description, orderPriority: (last?.orderPriority ?? -1) + 1 }).returning({ id: series.id });
    await purgeSiteCache(env);
    return Response.json({ id: created?.id, title, slug }, { status: 201 });
  } catch {
    return text("Unable to create series", 500);
  }
};

export const PATCH: APIRoute = async (context) => {
  const parsed = await parse(context, true);
  if (parsed instanceof Response) return parsed;
  const { env, id, description } = parsed;
  if (description === undefined) return text("description must be a string of at most 3000 characters", 400);
  try {
    const updated = await getDb(env).update(series).set({ description }).where(eq(series.id, id)).returning({ id: series.id });
    if (!updated.length) return text("Series not found", 404);
    await purgeSiteCache(env);
    return noContent();
  } catch {
    return text("Unable to update series", 500);
  }
};

export const DELETE: APIRoute = async (context) => {
  const parsed = await parse(context, true);
  if (parsed instanceof Response) return parsed;
  const { env, id } = parsed;
  try {
    const removed = await getDb(env).delete(series).where(eq(series.id, id)).returning({ id: series.id });
    if (!removed.length) return text("Series not found", 404);
    await purgeSiteCache(env);
    return noContent();
  } catch {
    return text("Unable to delete series", 500);
  }
};
