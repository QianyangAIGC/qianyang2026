CREATE TYPE "studio"."knowledge_index_state" AS ENUM('pending', 'processing', 'indexed', 'failed', 'disabled', 'deleting');--> statement-breakpoint
CREATE TABLE "studio"."knowledge_base_access" (
	"base_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "knowledge_base_access_base_id_user_id_pk" PRIMARY KEY("base_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "studio"."knowledge_chunks" (
	"document_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"ordinal" integer NOT NULL,
	"page" integer,
	"excerpt" text NOT NULL,
	"terms" text NOT NULL,
	CONSTRAINT "knowledge_chunks_document_id_version_ordinal_pk" PRIMARY KEY("document_id","version","ordinal")
);
--> statement-breakpoint
CREATE TABLE "studio"."knowledge_document_versions" (
	"document_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"source_asset_id" uuid NOT NULL,
	"remote_document_id" text,
	"indexed_at" timestamp with time zone,
	"chunk_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "knowledge_document_versions_document_id_version_pk" PRIMARY KEY("document_id","version"),
	CONSTRAINT "knowledge_versions_counters" CHECK ("studio"."knowledge_document_versions"."version" > 0 AND "studio"."knowledge_document_versions"."chunk_count" >= 0)
);
--> statement-breakpoint
ALTER TABLE "studio"."knowledge_bases" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "studio"."knowledge_documents" ADD COLUMN "index_state" "studio"."knowledge_index_state" DEFAULT 'disabled' NOT NULL;--> statement-breakpoint
ALTER TABLE "studio"."knowledge_documents" ADD COLUMN "indexed_version" integer;--> statement-breakpoint
ALTER TABLE "studio"."knowledge_documents" ADD COLUMN "state_version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "studio"."knowledge_documents" ADD COLUMN "enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "studio"."knowledge_documents" ADD COLUMN "public_authorized" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "studio"."knowledge_documents" ADD COLUMN "progress" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "studio"."knowledge_documents" ADD COLUMN "failure" text;--> statement-breakpoint
ALTER TABLE "studio"."knowledge_jobs" ADD COLUMN "lease_token" uuid;--> statement-breakpoint
ALTER TABLE "studio"."knowledge_base_access" ADD CONSTRAINT "knowledge_base_access_base_id_knowledge_bases_id_fk" FOREIGN KEY ("base_id") REFERENCES "studio"."knowledge_bases"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."knowledge_base_access" ADD CONSTRAINT "knowledge_base_access_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "studio"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."knowledge_chunks" ADD CONSTRAINT "knowledge_chunks_revision_fk" FOREIGN KEY ("document_id","version") REFERENCES "studio"."knowledge_document_versions"("document_id","version") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."knowledge_document_versions" ADD CONSTRAINT "knowledge_document_versions_document_id_knowledge_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "studio"."knowledge_documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."knowledge_document_versions" ADD CONSTRAINT "knowledge_document_versions_source_asset_id_media_assets_id_fk" FOREIGN KEY ("source_asset_id") REFERENCES "studio"."media_assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "knowledge_access_user_idx" ON "studio"."knowledge_base_access" USING btree ("user_id","base_id");--> statement-breakpoint
CREATE INDEX "knowledge_chunks_search_idx" ON "studio"."knowledge_chunks" USING gin (to_tsvector('simple'::regconfig, "terms"));--> statement-breakpoint
CREATE INDEX "knowledge_versions_asset_idx" ON "studio"."knowledge_document_versions" USING btree ("source_asset_id");--> statement-breakpoint
ALTER TABLE "studio"."knowledge_documents" ADD CONSTRAINT "knowledge_documents_progress_legal" CHECK ("studio"."knowledge_documents"."progress" BETWEEN 0 AND 100);
--> statement-breakpoint
INSERT INTO studio.knowledge_document_versions (document_id, version, source_asset_id, created_at)
SELECT id, version, source_asset_id, created_at FROM studio.knowledge_documents;
--> statement-breakpoint
INSERT INTO studio.knowledge_bases (key, title) VALUES
  ('company-introduction', '企业介绍知识库'),
  ('commercial-services', '商业服务知识库'),
  ('customer-cases', '客户案例知识库'),
  ('enterprise-technology', '企业技术知识库'),
  ('production-workflows', '项目制作流程知识库'),
  ('delivery-standards', '企业交付规范知识库'),
  ('business-cooperation', '商务合作知识库'),
  ('internal-governance', '企业内部管理知识库')
ON CONFLICT (key) DO NOTHING;
