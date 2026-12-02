import { sql } from "drizzle-orm";
import { check, index, jsonb, text, unique, uuid } from "drizzle-orm/pg-core";
import { entityId, instant, studio, timestamps } from "./base";
import { mediaAssets } from "./catalog";
import { users } from "./identity";

export const mediaUploads = studio.table("media_uploads", {
  assetId: uuid("asset_id").primaryKey().references(() => mediaAssets.id, { onDelete: "cascade" }),
  actorId: uuid("actor_id").notNull().references(() => users.id),
  uploadToken: uuid("upload_token").notNull(),
  remoteId: text("remote_id"),
  expiresAt: instant("expires_at").notNull(),
  parts: jsonb("parts").$type<Record<string, string>>().default({}).notNull(),
  ...timestamps(),
}, (table) => [
  unique("media_uploads_actor_token_uq").on(table.actorId, table.uploadToken),
  index("media_uploads_expiry_idx").on(table.expiresAt),
  check("media_uploads_parts_check", sql`jsonb_typeof(${table.parts}) = 'object'`),
]);

export const mediaDeletions = studio.table("media_deletions", {
  assetId: uuid("asset_id").primaryKey(),
  provider: text("provider").notNull(),
  bucket: text("bucket").notNull(),
  objectKey: text("object_key").notNull(),
  remoteId: text("remote_id"),
  ...timestamps(),
}, (table) => [index("media_deletions_queue_idx").on(table.createdAt, table.assetId)]);

export const mediaEmbeds = studio.table("media_embeds", {
  id: entityId(),
  title: text("title").notNull(),
  sourceUrl: text("source_url").notNull(),
  mode: text("mode").notNull(),
  ...timestamps(),
}, (table) => [
  index("media_embeds_created_idx").on(table.createdAt, table.id),
  check("media_embeds_mode_check", sql`${table.mode} IN ('iframe', 'video', 'link')`),
]);
