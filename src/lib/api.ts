import type { APIContext } from "astro";
import { hasAdminAccess } from "@/lib/access";

export const text = (message: string, status: number) => new Response(message, { status });
export const noContent = () => new Response(null, { status: 204 });

/** Admin auth + JSON body for `/api/admin/*`. Returns an error Response, or the env and parsed object body. */
export async function readAdminJson({ request, locals }: APIContext) {
  const env = locals.runtime.env;
  if (!await hasAdminAccess(request, env)) return text("Unauthorized", 401);
  let body: unknown;
  try { body = await request.json(); } catch { return text("Invalid JSON", 400); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return text("Body must be a JSON object", 400);
  return { env, body: body as Record<string, unknown> };
}

export const isPositiveId = (value: unknown): value is number => Number.isInteger(value) && (value as number) > 0;
