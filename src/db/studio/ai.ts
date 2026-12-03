import { sql } from "drizzle-orm";
import { boolean, check, foreignKey, index, integer, jsonb, primaryKey, text, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { entityId, instant, jobStatus, publicationStatus, studio, timestamps, visibility } from "./base";
import { icons, mediaAssets } from "./catalog";
import { users } from "./identity";

export const knowledgeBases = studio.table("knowledge_bases", {
  id: entityId(),
  key: text("key").notNull().unique(),
  title: text("title").notNull(),
  visibility: visibility("visibility").default("private").notNull(),
  enabled: boolean("enabled").default(false).notNull(),
  version: integer("version").default(1).notNull(),
  ...timestamps(),
});

export const knowledgeIndexState = studio.enum("knowledge_index_state", ["pending", "processing", "indexed", "failed", "disabled", "deleting"]);

export const knowledgeDocuments = studio.table("knowledge_documents", {
  id: entityId(),
  knowledgeBaseId: uuid("knowledge_base_id").notNull().references(() => knowledgeBases.id),
  sourceAssetId: uuid("source_asset_id").notNull().references(() => mediaAssets.id),
  title: text("title").notNull(),
  version: integer("version").default(1).notNull(),
  status: publicationStatus("status").default("draft").notNull(),
  indexState: knowledgeIndexState("index_state").default("disabled").notNull(),
  indexedVersion: integer("indexed_version"),
  stateVersion: integer("state_version").default(1).notNull(),
  enabled: boolean("enabled").default(false).notNull(),
  publicAuthorized: boolean("public_authorized").default(false).notNull(),
  progress: integer("progress").default(0).notNull(),
  failure: text("failure"),
  deletedAt: instant("deleted_at"),
  ...timestamps(),
}, (table) => [
  index("knowledge_documents_base_status_idx").on(table.knowledgeBaseId, table.status, table.id),
  index("knowledge_documents_source_idx").on(table.sourceAssetId),
  check("knowledge_documents_version_positive", sql`${table.version} > 0`),
  check("knowledge_documents_progress_legal", sql`${table.progress} BETWEEN 0 AND 100`),
]);

export const knowledgeBaseAccess = studio.table("knowledge_base_access", {
  baseId: uuid("base_id").notNull().references(() => knowledgeBases.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  createdAt: instant("created_at").defaultNow().notNull(),
}, (table) => [primaryKey({ columns: [table.baseId, table.userId] }), index("knowledge_access_user_idx").on(table.userId, table.baseId)]);

export const knowledgeDocumentVersions = studio.table("knowledge_document_versions", {
  documentId: uuid("document_id").notNull().references(() => knowledgeDocuments.id, { onDelete: "cascade" }),
  version: integer("version").notNull(),
  sourceAssetId: uuid("source_asset_id").notNull().references(() => mediaAssets.id),
  remoteDocumentId: text("remote_document_id"),
  indexedAt: instant("indexed_at"),
  chunkCount: integer("chunk_count").default(0).notNull(),
  createdAt: instant("created_at").defaultNow().notNull(),
}, (table) => [
  primaryKey({ columns: [table.documentId, table.version] }), index("knowledge_versions_asset_idx").on(table.sourceAssetId),
  check("knowledge_versions_counters", sql`${table.version} > 0 AND ${table.chunkCount} >= 0`),
]);

export const knowledgeChunks = studio.table("knowledge_chunks", {
  documentId: uuid("document_id").notNull(),
  version: integer("version").notNull(),
  ordinal: integer("ordinal").notNull(),
  page: integer("page"),
  excerpt: text("excerpt").notNull(),
  terms: text("terms").notNull(),
}, (table) => [
  primaryKey({ columns: [table.documentId, table.version, table.ordinal] }),
  foreignKey({ columns: [table.documentId, table.version], foreignColumns: [knowledgeDocumentVersions.documentId, knowledgeDocumentVersions.version],
    name: "knowledge_chunks_revision_fk" }).onDelete("cascade"),
  index("knowledge_chunks_search_idx").using("gin", sql`to_tsvector('simple'::regconfig, ${table.terms})`),
]);

export const knowledgeJobKind = studio.enum("knowledge_job_kind", ["index", "reindex", "remove"]);
export const knowledgeJobs = studio.table("knowledge_jobs", {
  id: entityId(),
  documentId: uuid("document_id").notNull().references(() => knowledgeDocuments.id),
  documentVersion: integer("document_version").notNull(),
  kind: knowledgeJobKind("kind").notNull(),
  idempotencyKey: text("idempotency_key").notNull().unique(),
  status: jobStatus("status").default("queued").notNull(),
  attempts: integer("attempts").default(0).notNull(),
  availableAt: instant("available_at").defaultNow().notNull(),
  leaseUntil: instant("lease_until"),
  leaseToken: uuid("lease_token"),
  errorCode: text("error_code"),
  ...timestamps(),
}, (table) => [
  index("knowledge_jobs_queue_idx").on(table.status, table.availableAt, table.id),
  index("knowledge_jobs_document_idx").on(table.documentId, table.createdAt),
  check("knowledge_jobs_counters_valid", sql`${table.attempts} >= 0 AND ${table.documentVersion} > 0`),
]);

export const aiProviders = studio.table("ai_providers", {
  id: entityId(),
  key: text("key").notNull().unique(),
  driver: text("driver").notNull(),
  baseUrl: text("base_url"),
  secretRef: text("secret_ref").notNull(),
  encryptedApiKey: text("encrypted_api_key"),
  enabled: boolean("enabled").default(false).notNull(),
  gatewayConfig: jsonb("gateway_config").$type<import("@/features/ai-gateway/contracts").ProviderConfig>(),
  gatewayVersion: integer("gateway_version").default(1).notNull(),
  gatewayDefault: boolean("gateway_default").default(false).notNull(),
  gatewayVerifiedAt: instant("gateway_verified_at"),
  ...timestamps(),
}, (table) => [
  check("ai_providers_secret_ref_format", sql`${table.secretRef} ~ '^STUDIO_[A-Z0-9_]+$'`),
  uniqueIndex("ai_providers_gateway_default_uq").on(table.gatewayDefault).where(sql`${table.gatewayDefault}`),
  check("ai_providers_gateway_default_enabled", sql`NOT ${table.gatewayDefault} OR (${table.enabled} AND ${table.gatewayConfig} IS NOT NULL)`),
]);

export const aiModelKind = studio.enum("ai_model_kind", ["chat", "embedding"]);
export const aiModels = studio.table("ai_models", {
  id: entityId(),
  providerId: uuid("provider_id").notNull().references(() => aiProviders.id),
  modelKey: text("model_key").notNull(),
  kind: aiModelKind("kind").notNull(),
  contextLimit: integer("context_limit"),
  enabled: boolean("enabled").default(false).notNull(),
  ...timestamps(),
}, (table) => [
  unique("ai_models_provider_key_uq").on(table.providerId, table.modelKey, table.kind),
  check("ai_models_context_limit_positive", sql`${table.contextLimit} > 0`),
]);

export const aiProfiles = studio.table("ai_profiles", {
  id: entityId(),
  key: text("key").notNull().unique(),
  name: text("name").notNull(),
  enabled: boolean("enabled").default(false).notNull(),
  ...timestamps(),
});

export const aiProfileVersions = studio.table("ai_profile_versions", {
  id: entityId(),
  profileId: uuid("profile_id").notNull().references(() => aiProfiles.id),
  modelId: uuid("model_id").references(() => aiModels.id),
  name: text("name"),
  iconId: uuid("icon_id").references(() => icons.id),
  restoredFromId: uuid("restored_from_id"),
  version: integer("version").notNull(),
  systemPrompt: text("system_prompt").notNull(),
  responseFormat: jsonb("response_format").$type<Record<string, unknown>>().default({}).notNull(),
  examples: jsonb("examples").$type<{ question: string; answer: string }[]>().default([]).notNull(),
  status: publicationStatus("status").default("draft").notNull(),
  publishedAt: instant("published_at"),
  ...timestamps(),
}, (table) => [
  unique("ai_profile_versions_number_uq").on(table.profileId, table.version),
  uniqueIndex("ai_profile_versions_one_published_uq").on(table.profileId).where(sql`${table.status} = 'published'`),
  index("ai_profile_versions_model_idx").on(table.modelId),
  check("ai_profile_versions_publication_valid", sql`${table.version} > 0 AND (${table.status} <> 'published' OR ${table.publishedAt} IS NOT NULL)`),
  check("ai_profile_versions_model_required", sql`${table.status} <> 'published' OR ${table.modelId} IS NOT NULL`),
  foreignKey({ columns: [table.restoredFromId], foreignColumns: [table.id], name: "ai_profile_versions_restored_from_fk" }),
]);

export const aiProfileKnowledge = studio.table("ai_profile_knowledge", {
  profileVersionId: uuid("profile_version_id").notNull().references(() => aiProfileVersions.id, { onDelete: "cascade" }),
  knowledgeBaseId: uuid("knowledge_base_id").notNull().references(() => knowledgeBases.id),
  ...timestamps(),
}, (table) => [
  primaryKey({ columns: [table.profileVersionId, table.knowledgeBaseId] }),
  index("ai_profile_knowledge_base_idx").on(table.knowledgeBaseId, table.profileVersionId),
]);

export const chatSessions = studio.table("chat_sessions", {
  id: entityId(),
  profileVersionId: uuid("profile_version_id").references(() => aiProfileVersions.id),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  visitorHash: text("visitor_hash"),
  expiresAt: instant("expires_at").notNull(),
  ...timestamps(),
}, (table) => [
  index("chat_sessions_expiry_idx").on(table.expiresAt, table.id),
  index("chat_sessions_profile_idx").on(table.profileVersionId),
  index("chat_sessions_user_idx").on(table.userId),
  index("chat_sessions_visitor_idx").on(table.visitorHash, table.expiresAt),
]);

export const chatMessageRole = studio.enum("chat_message_role", ["user", "assistant"]);
export const chatMessages = studio.table("chat_messages", {
  id: entityId(),
  sessionId: uuid("session_id").notNull().references(() => chatSessions.id, { onDelete: "cascade" }),
  sequence: integer("sequence").notNull(),
  role: chatMessageRole("role").notNull(),
  body: text("body").notNull(),
  ...timestamps(),
}, (table) => [
  unique("chat_messages_sequence_uq").on(table.sessionId, table.sequence),
  check("chat_messages_sequence_nonnegative", sql`${table.sequence} >= 0`),
]);

export const apiUsageLogs = studio.table("api_usage_logs", {
  id: entityId(),
  requestId: uuid("request_id").notNull().unique(),
  modelId: uuid("model_id").notNull().references(() => aiModels.id),
  chatSessionId: uuid("chat_session_id").references(() => chatSessions.id, { onDelete: "set null" }),
  outcome: text("outcome").notNull(),
  inputTokens: integer("input_tokens").default(0).notNull(),
  outputTokens: integer("output_tokens").default(0).notNull(),
  elapsedMs: integer("elapsed_ms").notNull(),
  usageReported: boolean("usage_reported").default(false).notNull(),
  ...timestamps(),
}, (table) => [
  index("api_usage_model_time_idx").on(table.modelId, table.createdAt),
  index("api_usage_session_idx").on(table.chatSessionId),
  check("api_usage_counters_nonnegative", sql`${table.inputTokens} >= 0 AND ${table.outputTokens} >= 0 AND ${table.elapsedMs} >= 0`),
]);

export const aiGatewayRuns = studio.table("ai_gateway_runs", {
  id: entityId(),
  providerId: uuid("provider_id").notNull().references(() => aiProviders.id),
  modelId: uuid("model_id").notNull().references(() => aiModels.id),
  sessionId: uuid("session_id").references(() => chatSessions.id, { onDelete: "set null" }),
  status: text("status").default("running").notNull(),
  leaseUntil: instant("lease_until").notNull(),
  stopRequested: boolean("stop_requested").default(false).notNull(),
  ...timestamps(),
}, (table) => [
  index("gateway_runs_provider_time_idx").on(table.providerId, table.createdAt),
  index("gateway_runs_provider_lease_idx").on(table.providerId, table.leaseUntil).where(sql`${table.status} = 'running'`),
  index("gateway_runs_session_idx").on(table.sessionId, table.status, table.leaseUntil),
  check("gateway_runs_status_valid", sql`${table.status} IN ('running', 'completed', 'failed', 'stopped', 'timeout')`),
]);
