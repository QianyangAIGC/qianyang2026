import { sql } from "drizzle-orm";
import { bigint, boolean, check, index, integer, jsonb, text, unique, uuid } from "drizzle-orm/pg-core";
import { entityId, instant, mediaKind, mediaStatus, publication, studio, timestamps, visibility } from "./base";

export const icons = studio.table("icons", {
  id: entityId(),
  registryKey: text("registry_key").notNull().unique(),
  label: text("label").notNull(),
  enabled: boolean("enabled").default(true).notNull(),
  ...timestamps(),
}, (table) => [check("icons_registry_key_format", sql`${table.registryKey} ~ '^[A-Za-z][A-Za-z0-9]{0,63}$'`)]);

export const mediaAssets = studio.table("media_assets", {
  id: entityId(),
  kind: mediaKind("kind").notNull(),
  provider: text("provider").notNull(),
  bucket: text("bucket").notNull(),
  objectKey: text("object_key").notNull(),
  fileName: text("file_name").notNull(),
  displayName: text("display_name"),
  category: text("category"),
  tags: text("tags").array().default(sql`'{}'::text[]`).notNull(),
  mimeType: text("mime_type").notNull(),
  sizeBytes: bigint("size_bytes", { mode: "bigint" }).notNull(),
  sha256: text("sha256"),
  altText: text("alt_text"),
  status: mediaStatus("status").default("pending").notNull(),
  visibility: visibility("visibility").default("private").notNull(),
  metadata: jsonb("metadata").$type<Record<string, unknown>>().default({}).notNull(),
  ...timestamps(),
  deletedAt: instant("deleted_at"),
}, (table) => [
  unique("media_assets_object_uq").on(table.provider, table.bucket, table.objectKey),
  index("media_assets_kind_status_idx").on(table.kind, table.status, table.createdAt),
  index("media_assets_category_idx").on(table.category),
  index("media_assets_tags_idx").using("gin", table.tags),
  check("media_assets_size_nonnegative", sql`${table.sizeBytes} >= 0`),
  check("media_assets_sha256_format", sql`${table.sha256} ~ '^[0-9a-f]{64}$'`),
]);

export const modelFormat = studio.enum("model_format", ["glb", "gltf", "ue_package"]);
export const modelAssets = studio.table("model_assets", {
  id: entityId(),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  summary: text("summary").default("").notNull(),
  format: modelFormat("format").notNull(),
  mediaAssetId: uuid("media_asset_id").notNull().unique().references(() => mediaAssets.id),
  posterAssetId: uuid("poster_asset_id").references(() => mediaAssets.id),
  previewVideoId: uuid("preview_video_id").references(() => mediaAssets.id),
  engineeringAssetId: uuid("engineering_asset_id").references(() => mediaAssets.id),
  category: text("category").default("prop").notNull(),
  software: text("software").array().default(sql`'{}'::text[]`).notNull(),
  faceCount: integer("face_count"),
  materialNotes: text("material_notes").default("").notNull(),
  parameters: jsonb("parameters").$type<{ name: string; value: string }[]>().default([]).notNull(),
  viewerSettings: jsonb("viewer_settings").$type<Record<string, unknown>>().default({}).notNull(),
  publicAuthorized: boolean("public_authorized").default(false).notNull(),
  engineeringDownload: boolean("engineering_download").default(false).notNull(),
  ...publication(),
  ...timestamps(),
}, (table) => [
  index("models_published_order_idx").on(table.position, table.id).where(sql`${table.status} = 'published' AND ${table.deletedAt} IS NULL`),
  index("models_poster_asset_idx").on(table.posterAssetId),
  index("models_video_asset_idx").on(table.previewVideoId),
  index("models_engineering_asset_idx").on(table.engineeringAssetId),
  index("models_category_idx").on(table.category, table.position, table.id),
  check("models_publication_valid", sql`${table.position} >= 0 AND ${table.version} > 0 AND (${table.status} <> 'published' OR (${table.publishedAt} IS NOT NULL AND ${table.deletedAt} IS NULL))`),
]);

export const companyProfiles = studio.table("company_profiles", {
  id: entityId(),
  key: text("key").default("primary").notNull().unique(),
  name: text("name").notNull(),
  summary: text("summary").default("").notNull(),
  description: text("description").default("").notNull(),
  logoAssetId: uuid("logo_asset_id").references(() => mediaAssets.id),
  featureAssetId: uuid("feature_asset_id").references(() => mediaAssets.id),
  capabilities: jsonb("capabilities").$type<{ title: string; detail: string }[]>().default([]).notNull(),
  milestones: jsonb("milestones").$type<{ title: string; detail: string }[]>().default([]).notNull(),
  workflow: jsonb("workflow").$type<{ title: string; detail: string }[]>().default([]).notNull(),
  version: integer("version").default(1).notNull(),
  ...timestamps(),
}, (table) => [check("company_profiles_single_company", sql`${table.key} = 'primary'`)]);

export const teamMembers = studio.table("team_members", {
  id: entityId(),
  companyId: uuid("company_id").notNull().references(() => companyProfiles.id),
  name: text("name").notNull(),
  jobTitle: text("job_title").notNull(),
  biography: text("biography").default("").notNull(),
  portraitAssetId: uuid("portrait_asset_id").references(() => mediaAssets.id),
  visible: boolean("visible").default(false).notNull(),
  position: integer("position").default(0).notNull(),
  ...timestamps(),
}, (table) => [index("team_members_company_order_idx").on(table.companyId, table.position, table.id)]);

export const companyHonors = studio.table("company_honors", {
  id: entityId(),
  companyId: uuid("company_id").notNull().references(() => companyProfiles.id),
  title: text("title").notNull(),
  issuer: text("issuer").notNull(),
  awardedAt: instant("awarded_at"),
  certificateAssetId: uuid("certificate_asset_id").references(() => mediaAssets.id),
  visible: boolean("visible").default(false).notNull(),
  position: integer("position").default(0).notNull(),
  ...timestamps(),
}, (table) => [index("company_honors_company_order_idx").on(table.companyId, table.position, table.id)]);
