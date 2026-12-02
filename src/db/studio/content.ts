import { sql } from "drizzle-orm";
import { boolean, check, date, index, integer, jsonb, primaryKey, text, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";
import { blockKind, entityId, publication, studio, timestamps } from "./base";
import { icons, mediaAssets, modelAssets } from "./catalog";

const categoryFields = () => ({
  id: entityId(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  iconId: uuid("icon_id").references(() => icons.id),
  position: integer("position").default(0).notNull(),
  enabled: boolean("enabled").default(true).notNull(),
  ...timestamps(),
});

export const projectCategories = studio.table("project_categories", categoryFields(), (table) => [
  index("project_categories_icon_idx").on(table.iconId),
  index("project_categories_order_idx").on(table.position, table.id),
]);
export const serviceCategories = studio.table("service_categories", categoryFields(), (table) => [
  index("service_categories_icon_idx").on(table.iconId),
  index("service_categories_order_idx").on(table.position, table.id),
]);

const contentFields = () => ({
  id: entityId(),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  summary: text("summary").default("").notNull(),
  coverAssetId: uuid("cover_asset_id").references(() => mediaAssets.id),
  ...publication(),
  ...timestamps(),
});

// Constraint and index expressions use table columns supplied by the owning table.
function publicationRules(name: string, table: Record<"position" | "id" | "status" | "deletedAt" | "publishedAt" | "version", AnyPgColumn>) {
  return [
    index(`${name}_published_order_idx`).on(table.position, table.id).where(sql`${table.status} = 'published' AND ${table.deletedAt} IS NULL`),
    check(`${name}_publication_valid`, sql`${table.position} >= 0 AND ${table.version} > 0 AND (${table.status} <> 'published' OR (${table.publishedAt} IS NOT NULL AND ${table.deletedAt} IS NULL))`),
  ];
}

export const projects = studio.table("projects", {
  ...contentFields(),
  englishTitle: text("english_title").default("").notNull(),
  customerName: text("customer_name").default("").notNull(),
  customerPublic: boolean("customer_public").default(false).notNull(),
  publicAuthorized: boolean("public_authorized").default(false).notNull(),
  productionDate: date("production_date"),
  tools: text("tools").array().default(sql`'{}'::text[]`).notNull(),
  projectRole: text("project_role").default("").notNull(),
  tags: text("tags").array().default(sql`'{}'::text[]`).notNull(),
  featured: boolean("featured").default(false).notNull(),
}, (table) => [
  ...publicationRules("projects", table),
  index("projects_cover_asset_idx").on(table.coverAssetId),
]);
export const services = studio.table("services", {
  ...contentFields(),
  categoryId: uuid("category_id").references(() => serviceCategories.id),
  publicAuthorized: boolean("public_authorized").default(false).notNull(),
  details: jsonb("details").$type<Record<string, unknown>>().default({}).notNull(),
}, (table) => [
  ...publicationRules("services", table),
  index("services_category_idx").on(table.categoryId),
  index("services_cover_asset_idx").on(table.coverAssetId),
]);

export const projectCategoryLinks = studio.table("project_category_links", {
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  categoryId: uuid("category_id").notNull().references(() => projectCategories.id),
  ...timestamps(),
}, (table) => [
  primaryKey({ columns: [table.projectId, table.categoryId] }),
  index("project_category_links_category_idx").on(table.categoryId, table.projectId),
]);

export const projectServiceLinks = studio.table("project_service_links", {
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  serviceId: uuid("service_id").notNull().references(() => services.id, { onDelete: "cascade" }),
  ...timestamps(),
}, (table) => [
  primaryKey({ columns: [table.projectId, table.serviceId] }),
  index("project_service_links_service_idx").on(table.serviceId, table.projectId),
]);

const blockFields = () => ({
  id: entityId(),
  kind: blockKind("kind").notNull(),
  schemaVersion: integer("schema_version").default(1).notNull(),
  position: integer("position").default(0).notNull(),
  config: jsonb("config").$type<Record<string, unknown>>().notNull(),
  mediaAssetId: uuid("media_asset_id").references(() => mediaAssets.id),
  ...timestamps(),
});

export const projectBlocks = studio.table("project_blocks", {
  ...blockFields(),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
}, (table) => [
  index("project_blocks_owner_order_idx").on(table.projectId, table.position, table.id),
  index("project_blocks_media_idx").on(table.mediaAssetId),
  check("project_blocks_config_check", sql`jsonb_typeof(${table.config}) = 'object' AND ${table.schemaVersion} > 0 AND ${table.position} >= 0 AND ((${table.kind}::text IN ('image', 'video', 'model', 'model_3d', 'download')) = (${table.mediaAssetId} IS NOT NULL))`),
]);

export const projectBlockMedia = studio.table("project_block_media", {
  blockId: uuid("block_id").notNull().references(() => projectBlocks.id, { onDelete: "cascade" }),
  position: integer("position").notNull(),
  assetId: uuid("asset_id").notNull().references(() => mediaAssets.id),
}, (table) => [
  primaryKey({ columns: [table.blockId, table.position] }),
  index("project_block_media_asset_idx").on(table.assetId),
]);

export const serviceBlocks = studio.table("service_blocks", {
  ...blockFields(),
  serviceId: uuid("service_id").notNull().references(() => services.id, { onDelete: "cascade" }),
}, (table) => [
  index("service_blocks_owner_order_idx").on(table.serviceId, table.position, table.id),
  index("service_blocks_media_idx").on(table.mediaAssetId),
  check("service_blocks_config_check", sql`jsonb_typeof(${table.config}) = 'object' AND ${table.schemaVersion} > 0 AND ${table.position} >= 0 AND ((${table.kind}::text IN ('image', 'video', 'model', 'model_3d', 'download')) = (${table.mediaAssetId} IS NOT NULL))`),
]);

export const caseStudies = studio.table("case_studies", {
  id: entityId(),
  projectId: uuid("project_id").notNull().unique().references(() => projects.id, { onDelete: "cascade" }),
  challenge: text("challenge").notNull(),
  approach: text("approach").notNull(),
  outcome: text("outcome").notNull(),
  ...timestamps(),
});

export const technologyModules = studio.table("technology_modules", {
  ...contentFields(),
  publicAuthorized: boolean("public_authorized").default(false).notNull(),
  description: text("description").default("").notNull(),
  iconId: uuid("icon_id").references(() => icons.id),
}, (table) => [
  ...publicationRules("technology_modules", table),
  index("technology_modules_icon_idx").on(table.iconId),
]);

export const interactiveDemos = studio.table("interactive_demos", {
  ...contentFields(),
  publicAuthorized: boolean("public_authorized").default(false).notNull(),
  technologyModuleId: uuid("technology_module_id").references(() => technologyModules.id),
  modelAssetId: uuid("model_asset_id").references(() => modelAssets.id),
  primaryAssetId: uuid("primary_asset_id").references(() => mediaAssets.id),
  secondaryAssetId: uuid("secondary_asset_id").references(() => mediaAssets.id),
  demoKey: text("demo_key").notNull(),
  settings: jsonb("settings").$type<Record<string, unknown>>().default({}).notNull(),
}, (table) => [
  ...publicationRules("interactive_demos", table),
  index("interactive_demos_technology_idx").on(table.technologyModuleId),
  index("interactive_demos_model_idx").on(table.modelAssetId),
  index("interactive_demos_primary_asset_idx").on(table.primaryAssetId),
  index("interactive_demos_secondary_asset_idx").on(table.secondaryAssetId),
  check("interactive_demos_settings_object", sql`jsonb_typeof(${table.settings}) = 'object'`),
]);

export const technologyBlocks = studio.table("technology_blocks", {
  ...blockFields(),
  technologyId: uuid("technology_id").notNull().references(() => technologyModules.id, { onDelete: "cascade" }),
}, (table) => [
  index("technology_blocks_order_idx").on(table.technologyId, table.position, table.id),
  index("technology_blocks_asset_idx").on(table.mediaAssetId),
  check("technology_blocks_config_check", sql`jsonb_typeof(${table.config}) = 'object' AND ${table.schemaVersion} > 0 AND ${table.position} >= 0 AND ((${table.kind}::text IN ('image', 'video', 'model', 'model_3d', 'download')) = (${table.mediaAssetId} IS NOT NULL))`),
]);

const blockMediaFields = () => ({
  position: integer("position").notNull(),
  assetId: uuid("asset_id").notNull().references(() => mediaAssets.id),
});

export const serviceBlockMedia = studio.table("service_block_media", {
  ...blockMediaFields(),
  blockId: uuid("block_id").notNull().references(() => serviceBlocks.id, { onDelete: "cascade" }),
}, (table) => [primaryKey({ columns: [table.blockId, table.position] }), index("service_block_media_asset_idx").on(table.assetId)]);

export const technologyBlockMedia = studio.table("technology_block_media", {
  ...blockMediaFields(),
  blockId: uuid("block_id").notNull().references(() => technologyBlocks.id, { onDelete: "cascade" }),
}, (table) => [primaryKey({ columns: [table.blockId, table.position] }), index("technology_block_media_asset_idx").on(table.assetId)]);

export const labGenerationDays = studio.table("lab_generation_days", {
  day: date("day").primaryKey(),
  attempts: integer("attempts").notNull(),
}, (table) => [check("lab_generation_days_attempts_check", sql`${table.attempts} > 0`)]);

export const modelProjects = studio.table("model_projects", {
  modelId: uuid("model_id").notNull().references(() => modelAssets.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
}, (table) => [
  primaryKey({ columns: [table.modelId, table.projectId] }),
  index("model_projects_project_idx").on(table.projectId),
]);
