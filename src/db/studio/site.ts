import { sql } from "drizzle-orm";
import { boolean, check, index, integer, jsonb, primaryKey, text, unique, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";
import { entityId, instant, studio, timestamps } from "./base";
import { icons, mediaAssets } from "./catalog";
import { projects, services } from "./content";
import { users } from "./identity";

export const navigationItems = studio.table("navigation_items", {
  id: entityId(),
  parentId: uuid("parent_id").references((): AnyPgColumn => navigationItems.id),
  iconId: uuid("icon_id").references(() => icons.id),
  area: text("area").notNull(),
  key: text("key").notNull().unique(),
  label: text("label").notNull(),
  href: text("href").notNull(),
  position: integer("position").default(0).notNull(),
  enabled: boolean("enabled").default(false).notNull(),
  ...timestamps(),
}, (table) => [
  index("navigation_items_area_order_idx").on(table.area, table.enabled, table.position, table.id),
  index("navigation_items_parent_idx").on(table.parentId),
  index("navigation_items_icon_idx").on(table.iconId),
  check("navigation_items_parent_check", sql`${table.parentId} <> ${table.id}`),
  check("navigation_items_area_check", sql`${table.area} IN ('header', 'footer')`),
]);

export const siteSettings = studio.table("site_settings", {
  id: entityId(),
  key: text("key").default("primary").notNull().unique(),
  siteTitle: text("site_title").notNull(),
  defaultDescription: text("default_description").default("").notNull(),
  email: text("email"),
  ogAssetId: uuid("og_asset_id").references(() => mediaAssets.id),
  heroTitle: text("hero_title").default("Create\nBeyond\nImagination.").notNull(),
  heroAssetId: uuid("hero_asset_id").references(() => mediaAssets.id),
  showreelAssetId: uuid("showreel_asset_id").references(() => mediaAssets.id),
  showreelUrl: text("showreel_url").default("").notNull(),
  socialLinks: jsonb("social_links").$type<{ label: string; href: string }[]>().default([]).notNull(),
  logoAssetId: uuid("logo_asset_id").references(() => mediaAssets.id),
  faviconAssetId: uuid("favicon_asset_id").references(() => mediaAssets.id),
  presentation: jsonb("presentation").$type<Record<string, unknown>>().default({}).notNull(),
  version: integer("version").default(1).notNull(),
  updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
  ...timestamps(),
}, (table) => [check("site_settings_single_site", sql`${table.key} = 'primary' AND ${table.version} > 0`)]);

export const siteSettingRevisions = studio.table("site_setting_revisions", {
  id: entityId(),
  siteId: uuid("site_id").notNull().references(() => siteSettings.id),
  version: integer("version").notNull(),
  published: boolean("published").default(false).notNull(),
  snapshot: jsonb("snapshot").$type<Record<string, unknown>>().notNull(),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: instant("created_at").defaultNow().notNull(),
}, (table) => [unique("site_settings_revision_unique").on(table.siteId, table.version)]);

export const publicRequestLimits = studio.table("public_request_limits", {
  key: text("key").notNull(), bucket: instant("bucket").notNull(), attempts: integer("attempts").default(1).notNull(),
}, (table) => [primaryKey({ columns: [table.key, table.bucket] }), index("public_limits_bucket_idx").on(table.bucket)]);

export const auditLogs = studio.table("audit_logs", {
  id: entityId(),
  actorId: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
  requestId: uuid("request_id").notNull(),
  action: text("action").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: uuid("entity_id").notNull(),
  changes: jsonb("changes").$type<Record<string, unknown>>().default({}).notNull(),
  createdAt: instant("created_at").defaultNow().notNull(),
}, (table) => [
  index("audit_logs_entity_time_idx").on(table.entityType, table.entityId, table.createdAt),
  index("audit_logs_actor_time_idx").on(table.actorId, table.createdAt),
  index("audit_logs_request_idx").on(table.requestId),
]);

export const leadStatus = studio.enum("lead_status", ["new", "qualified", "in_progress", "closed", "spam"]);
export const leads = studio.table("leads", {
  id: entityId(),
  contactName: text("contact_name").notNull(),
  email: text("email"),
  phone: text("phone"),
  projectType: text("project_type"),
  budget: text("budget"),
  deliveryDate: text("delivery_date"),
  summary: text("summary"),
  submissionId: uuid("submission_id"),
  submissionOwner: text("submission_owner"),
  organization: text("organization"),
  requirement: text("requirement").notNull(),
  projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
  serviceId: uuid("service_id").references(() => services.id, { onDelete: "set null" }),
  assignedTo: uuid("assigned_to").references(() => users.id, { onDelete: "set null" }),
  status: leadStatus("status").default("new").notNull(),
  consentAt: instant("consent_at").notNull(),
  expiresAt: instant("expires_at").notNull(),
  ...timestamps(),
}, (table) => [
  index("leads_status_time_idx").on(table.status, table.createdAt, table.id),
  index("leads_expiry_idx").on(table.expiresAt),
  index("leads_assignee_idx").on(table.assignedTo),
  unique("leads_submission_unique").on(table.submissionOwner, table.submissionId),
  check("leads_retention_valid", sql`${table.expiresAt} > ${table.consentAt}`),
]);
