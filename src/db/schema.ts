import { index, integer, primaryKey, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";

export const photos = sqliteTable("photos", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  slug: text("slug").notNull().unique(),
  keyPrefix: text("key_prefix").notNull(),
  width: integer("width").notNull(),
  height: integer("height").notNull(),
  aspectRatio: real("aspect_ratio").notNull(),
  lqip: text("lqip").notNull(),
  orderPriority: real("order_priority").notNull().default(0),
  bgColor: text("bg_color").notNull().default("#0A0A0A"),
  customMeta: text("custom_meta").notNull().default("{}"),
  published: integer("published", { mode: "boolean" }).notNull().default(false),
  /** Published photos with this off appear only in their series, not on the home page. */
  showOnHome: integer("show_on_home", { mode: "boolean" }).notNull().default(true),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table) => [
  index("photos_published_priority").on(table.published, table.orderPriority),
  index("photos_priority").on(table.orderPriority),
]);

export const photoIngestSources = sqliteTable("photo_ingest_sources", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  provider: text("provider").notNull(),
  sourceId: text("source_id").notNull(),
  sourceRevision: text("source_revision").notNull(),
  sourceKey: text("source_key").notNull(),
  status: text("status", { enum: ["processing", "ready", "failed"] }).notNull(),
  photoId: integer("photo_id").references(() => photos.id, { onDelete: "set null" }),
  error: text("error"),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table) => [
  uniqueIndex("photo_ingest_sources_identity").on(table.provider, table.sourceId, table.sourceRevision),
  index("photo_ingest_sources_photo").on(table.photoId),
]);

export const series = sqliteTable("series", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  orderPriority: real("order_priority").notNull().default(0),
});

export const photoSeries = sqliteTable("photo_series", {
  photoId: integer("photo_id").notNull().references(() => photos.id, { onDelete: "cascade" }),
  seriesId: integer("series_id").notNull().references(() => series.id, { onDelete: "cascade" }),
}, (table) => [
  primaryKey({ columns: [table.photoId, table.seriesId], name: "photo_series_pk" }),
  index("photo_series_series").on(table.seriesId),
]);

export const siteSettings = sqliteTable("site_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull().default(""),
});
export const SITE_SETTING_KEYS = ["home_heading", "home_description"] as const;
export type SiteSettingKey = (typeof SITE_SETTING_KEYS)[number];
export type SiteSettings = Record<SiteSettingKey, string>;

export const metadataDefinitions = sqliteTable("metadata_definitions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  key: text("key").notNull().unique(),
  label: text("label").notNull(),
  type: text("type", { enum: ["text", "number", "date", "select", "boolean"] }).notNull().default("text"),
  optionsJson: text("options_json").notNull().default("[]"),
});

