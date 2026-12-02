import { integer, pgSchema, timestamp, uuid } from "drizzle-orm/pg-core";

export const studio = pgSchema("studio");
export const publicationStatus = studio.enum("publication_status", ["draft", "published", "hidden"]);
export const mediaKind = studio.enum("media_kind", ["image", "video", "model", "document", "archive", "audio"]);
export const mediaStatus = studio.enum("media_status", ["pending", "ready", "quarantined", "failed"]);
export const visibility = studio.enum("visibility", ["public", "private"]);
export const jobStatus = studio.enum("job_status", ["queued", "running", "succeeded", "failed", "cancelled"]);
export const blockKind = studio.enum("block_kind", [
  "text", "quote", "image", "video", "model", "download", "rich_text", "heading", "gallery",
  "video_embed", "model_3d", "comparison", "workflow", "specification", "code", "external_link", "divider",
]);

export const entityId = () => uuid("id").defaultRandom().primaryKey();
export const instant = (name: string) => timestamp(name, { withTimezone: true });
export const timestamps = () => ({
  createdAt: instant("created_at").defaultNow().notNull(),
  updatedAt: instant("updated_at").defaultNow().notNull(),
});
export const publication = () => ({
  status: publicationStatus("status").default("draft").notNull(),
  position: integer("position").default(0).notNull(),
  version: integer("version").default(1).notNull(),
  publishedAt: instant("published_at"),
  deletedAt: instant("deleted_at"),
});
