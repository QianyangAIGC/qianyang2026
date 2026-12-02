CREATE SCHEMA "studio";
--> statement-breakpoint
CREATE TYPE "studio"."block_kind" AS ENUM('text', 'quote', 'image', 'video', 'model', 'download');--> statement-breakpoint
CREATE TYPE "studio"."job_status" AS ENUM('queued', 'running', 'succeeded', 'failed', 'cancelled');--> statement-breakpoint
CREATE TYPE "studio"."media_kind" AS ENUM('image', 'video', 'model', 'document', 'archive', 'audio');--> statement-breakpoint
CREATE TYPE "studio"."media_status" AS ENUM('pending', 'ready', 'quarantined', 'failed');--> statement-breakpoint
CREATE TYPE "studio"."publication_status" AS ENUM('draft', 'published', 'hidden');--> statement-breakpoint
CREATE TYPE "studio"."visibility" AS ENUM('public', 'private');--> statement-breakpoint
CREATE TYPE "studio"."model_format" AS ENUM('glb', 'gltf', 'ue_package');--> statement-breakpoint
CREATE TYPE "studio"."ai_model_kind" AS ENUM('chat', 'embedding');--> statement-breakpoint
CREATE TYPE "studio"."chat_message_role" AS ENUM('user', 'assistant');--> statement-breakpoint
CREATE TYPE "studio"."knowledge_job_kind" AS ENUM('index', 'reindex', 'remove');--> statement-breakpoint
CREATE TYPE "studio"."lead_status" AS ENUM('new', 'qualified', 'in_progress', 'closed', 'spam');--> statement-breakpoint
CREATE TABLE "studio"."company_honors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"title" text NOT NULL,
	"issuer" text NOT NULL,
	"awarded_at" timestamp with time zone,
	"certificate_asset_id" uuid,
	"visible" boolean DEFAULT false NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "studio"."company_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text DEFAULT 'primary' NOT NULL,
	"name" text NOT NULL,
	"summary" text DEFAULT '' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"logo_asset_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "company_profiles_key_unique" UNIQUE("key"),
	CONSTRAINT "company_profiles_single_company" CHECK ("studio"."company_profiles"."key" = 'primary')
);
--> statement-breakpoint
CREATE TABLE "studio"."icons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"registry_key" text NOT NULL,
	"label" text NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "icons_registry_key_unique" UNIQUE("registry_key"),
	CONSTRAINT "icons_registry_key_format" CHECK ("studio"."icons"."registry_key" ~ '^[A-Za-z][A-Za-z0-9]{0,63}$')
);
--> statement-breakpoint
CREATE TABLE "studio"."media_assets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" "studio"."media_kind" NOT NULL,
	"provider" text NOT NULL,
	"bucket" text NOT NULL,
	"object_key" text NOT NULL,
	"file_name" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" bigint NOT NULL,
	"sha256" text,
	"alt_text" text,
	"status" "studio"."media_status" DEFAULT 'pending' NOT NULL,
	"visibility" "studio"."visibility" DEFAULT 'private' NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "media_assets_object_uq" UNIQUE("provider","bucket","object_key"),
	CONSTRAINT "media_assets_size_nonnegative" CHECK ("studio"."media_assets"."size_bytes" >= 0),
	CONSTRAINT "media_assets_sha256_format" CHECK ("studio"."media_assets"."sha256" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "studio"."model_assets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"summary" text DEFAULT '' NOT NULL,
	"format" "studio"."model_format" NOT NULL,
	"media_asset_id" uuid NOT NULL,
	"poster_asset_id" uuid,
	"status" "studio"."publication_status" DEFAULT 'draft' NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"published_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "model_assets_slug_unique" UNIQUE("slug"),
	CONSTRAINT "model_assets_media_asset_id_unique" UNIQUE("media_asset_id"),
	CONSTRAINT "models_publication_valid" CHECK ("studio"."model_assets"."position" >= 0 AND "studio"."model_assets"."version" > 0 AND ("studio"."model_assets"."status" <> 'published' OR ("studio"."model_assets"."published_at" IS NOT NULL AND "studio"."model_assets"."deleted_at" IS NULL)))
);
--> statement-breakpoint
CREATE TABLE "studio"."team_members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"name" text NOT NULL,
	"job_title" text NOT NULL,
	"biography" text DEFAULT '' NOT NULL,
	"portrait_asset_id" uuid,
	"visible" boolean DEFAULT false NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "studio"."case_studies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"challenge" text NOT NULL,
	"approach" text NOT NULL,
	"outcome" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "case_studies_project_id_unique" UNIQUE("project_id")
);
--> statement-breakpoint
CREATE TABLE "studio"."interactive_demos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"summary" text DEFAULT '' NOT NULL,
	"cover_asset_id" uuid,
	"status" "studio"."publication_status" DEFAULT 'draft' NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"published_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"technology_module_id" uuid,
	"model_asset_id" uuid,
	"demo_key" text NOT NULL,
	"settings" jsonb DEFAULT '{}'::jsonb NOT NULL,
	CONSTRAINT "interactive_demos_slug_unique" UNIQUE("slug"),
	CONSTRAINT "interactive_demos_publication_valid" CHECK ("studio"."interactive_demos"."position" >= 0 AND "studio"."interactive_demos"."version" > 0 AND ("studio"."interactive_demos"."status" <> 'published' OR ("studio"."interactive_demos"."published_at" IS NOT NULL AND "studio"."interactive_demos"."deleted_at" IS NULL))),
	CONSTRAINT "interactive_demos_settings_object" CHECK (jsonb_typeof("studio"."interactive_demos"."settings") = 'object')
);
--> statement-breakpoint
CREATE TABLE "studio"."project_blocks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" "studio"."block_kind" NOT NULL,
	"schema_version" integer DEFAULT 1 NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"config" jsonb NOT NULL,
	"media_asset_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"project_id" uuid NOT NULL,
	CONSTRAINT "project_blocks_config_check" CHECK (jsonb_typeof("studio"."project_blocks"."config") = 'object' AND "studio"."project_blocks"."schema_version" > 0 AND "studio"."project_blocks"."position" >= 0 AND (("studio"."project_blocks"."kind" IN ('text', 'quote')) = ("studio"."project_blocks"."media_asset_id" IS NULL)))
);
--> statement-breakpoint
CREATE TABLE "studio"."project_categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"icon_id" uuid,
	"position" integer DEFAULT 0 NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_categories_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "studio"."project_category_links" (
	"project_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_category_links_project_id_category_id_pk" PRIMARY KEY("project_id","category_id")
);
--> statement-breakpoint
CREATE TABLE "studio"."projects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"summary" text DEFAULT '' NOT NULL,
	"cover_asset_id" uuid,
	"status" "studio"."publication_status" DEFAULT 'draft' NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"published_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "projects_slug_unique" UNIQUE("slug"),
	CONSTRAINT "projects_publication_valid" CHECK ("studio"."projects"."position" >= 0 AND "studio"."projects"."version" > 0 AND ("studio"."projects"."status" <> 'published' OR ("studio"."projects"."published_at" IS NOT NULL AND "studio"."projects"."deleted_at" IS NULL)))
);
--> statement-breakpoint
CREATE TABLE "studio"."service_blocks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" "studio"."block_kind" NOT NULL,
	"schema_version" integer DEFAULT 1 NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"config" jsonb NOT NULL,
	"media_asset_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"service_id" uuid NOT NULL,
	CONSTRAINT "service_blocks_config_check" CHECK (jsonb_typeof("studio"."service_blocks"."config") = 'object' AND "studio"."service_blocks"."schema_version" > 0 AND "studio"."service_blocks"."position" >= 0 AND (("studio"."service_blocks"."kind" IN ('text', 'quote')) = ("studio"."service_blocks"."media_asset_id" IS NULL)))
);
--> statement-breakpoint
CREATE TABLE "studio"."service_categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"icon_id" uuid,
	"position" integer DEFAULT 0 NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "service_categories_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "studio"."services" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"summary" text DEFAULT '' NOT NULL,
	"cover_asset_id" uuid,
	"status" "studio"."publication_status" DEFAULT 'draft' NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"published_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"category_id" uuid,
	CONSTRAINT "services_slug_unique" UNIQUE("slug"),
	CONSTRAINT "services_publication_valid" CHECK ("studio"."services"."position" >= 0 AND "studio"."services"."version" > 0 AND ("studio"."services"."status" <> 'published' OR ("studio"."services"."published_at" IS NOT NULL AND "studio"."services"."deleted_at" IS NULL)))
);
--> statement-breakpoint
CREATE TABLE "studio"."technology_modules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"summary" text DEFAULT '' NOT NULL,
	"cover_asset_id" uuid,
	"status" "studio"."publication_status" DEFAULT 'draft' NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"published_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"icon_id" uuid,
	CONSTRAINT "technology_modules_slug_unique" UNIQUE("slug"),
	CONSTRAINT "technology_modules_publication_valid" CHECK ("studio"."technology_modules"."position" >= 0 AND "studio"."technology_modules"."version" > 0 AND ("studio"."technology_modules"."status" <> 'published' OR ("studio"."technology_modules"."published_at" IS NOT NULL AND "studio"."technology_modules"."deleted_at" IS NULL)))
);
--> statement-breakpoint
CREATE TABLE "studio"."roles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"label" text NOT NULL,
	"capabilities" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "roles_key_unique" UNIQUE("key"),
	CONSTRAINT "roles_capabilities_array" CHECK (jsonb_typeof("studio"."roles"."capabilities") = 'array')
);
--> statement-breakpoint
CREATE TABLE "studio"."user_roles" (
	"user_id" uuid NOT NULL,
	"role_id" uuid NOT NULL,
	"assigned_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_roles_user_id_role_id_pk" PRIMARY KEY("user_id","role_id")
);
--> statement-breakpoint
CREATE TABLE "studio"."users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"identity_provider" text NOT NULL,
	"identity_subject" text NOT NULL,
	"display_name" text NOT NULL,
	"email" text,
	"disabled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_identity_uq" UNIQUE("identity_provider","identity_subject")
);
--> statement-breakpoint
CREATE TABLE "studio"."ai_models" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider_id" uuid NOT NULL,
	"model_key" text NOT NULL,
	"kind" "studio"."ai_model_kind" NOT NULL,
	"context_limit" integer,
	"enabled" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_models_provider_key_uq" UNIQUE("provider_id","model_key","kind"),
	CONSTRAINT "ai_models_context_limit_positive" CHECK ("studio"."ai_models"."context_limit" > 0)
);
--> statement-breakpoint
CREATE TABLE "studio"."ai_profile_knowledge" (
	"profile_version_id" uuid NOT NULL,
	"knowledge_base_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_profile_knowledge_profile_version_id_knowledge_base_id_pk" PRIMARY KEY("profile_version_id","knowledge_base_id")
);
--> statement-breakpoint
CREATE TABLE "studio"."ai_profile_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"profile_id" uuid NOT NULL,
	"model_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"system_prompt" text NOT NULL,
	"response_format" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"examples" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" "studio"."publication_status" DEFAULT 'draft' NOT NULL,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_profile_versions_number_uq" UNIQUE("profile_id","version"),
	CONSTRAINT "ai_profile_versions_publication_valid" CHECK ("studio"."ai_profile_versions"."version" > 0 AND ("studio"."ai_profile_versions"."status" <> 'published' OR "studio"."ai_profile_versions"."published_at" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "studio"."ai_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_profiles_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "studio"."ai_providers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"driver" text NOT NULL,
	"base_url" text,
	"secret_ref" text NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_providers_key_unique" UNIQUE("key"),
	CONSTRAINT "ai_providers_secret_ref_format" CHECK ("studio"."ai_providers"."secret_ref" ~ '^STUDIO_[A-Z0-9_]+$')
);
--> statement-breakpoint
CREATE TABLE "studio"."api_usage_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"model_id" uuid NOT NULL,
	"chat_session_id" uuid,
	"outcome" text NOT NULL,
	"input_tokens" integer DEFAULT 0 NOT NULL,
	"output_tokens" integer DEFAULT 0 NOT NULL,
	"elapsed_ms" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "api_usage_logs_request_id_unique" UNIQUE("request_id"),
	CONSTRAINT "api_usage_counters_nonnegative" CHECK ("studio"."api_usage_logs"."input_tokens" >= 0 AND "studio"."api_usage_logs"."output_tokens" >= 0 AND "studio"."api_usage_logs"."elapsed_ms" >= 0)
);
--> statement-breakpoint
CREATE TABLE "studio"."chat_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"sequence" integer NOT NULL,
	"role" "studio"."chat_message_role" NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chat_messages_sequence_uq" UNIQUE("session_id","sequence"),
	CONSTRAINT "chat_messages_sequence_nonnegative" CHECK ("studio"."chat_messages"."sequence" >= 0)
);
--> statement-breakpoint
CREATE TABLE "studio"."chat_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"profile_version_id" uuid NOT NULL,
	"user_id" uuid,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "studio"."knowledge_bases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"title" text NOT NULL,
	"visibility" "studio"."visibility" DEFAULT 'private' NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "knowledge_bases_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "studio"."knowledge_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"knowledge_base_id" uuid NOT NULL,
	"source_asset_id" uuid NOT NULL,
	"title" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"status" "studio"."publication_status" DEFAULT 'draft' NOT NULL,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "knowledge_documents_version_positive" CHECK ("studio"."knowledge_documents"."version" > 0)
);
--> statement-breakpoint
CREATE TABLE "studio"."knowledge_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"document_id" uuid NOT NULL,
	"document_version" integer NOT NULL,
	"kind" "studio"."knowledge_job_kind" NOT NULL,
	"idempotency_key" text NOT NULL,
	"status" "studio"."job_status" DEFAULT 'queued' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"available_at" timestamp with time zone DEFAULT now() NOT NULL,
	"lease_until" timestamp with time zone,
	"error_code" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "knowledge_jobs_idempotency_key_unique" UNIQUE("idempotency_key"),
	CONSTRAINT "knowledge_jobs_counters_valid" CHECK ("studio"."knowledge_jobs"."attempts" >= 0 AND "studio"."knowledge_jobs"."document_version" > 0)
);
--> statement-breakpoint
CREATE TABLE "studio"."audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_id" uuid,
	"request_id" uuid NOT NULL,
	"action" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"changes" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "studio"."leads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"contact_name" text NOT NULL,
	"email" text NOT NULL,
	"organization" text,
	"requirement" text NOT NULL,
	"project_id" uuid,
	"service_id" uuid,
	"assigned_to" uuid,
	"status" "studio"."lead_status" DEFAULT 'new' NOT NULL,
	"consent_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "leads_retention_valid" CHECK ("studio"."leads"."expires_at" > "studio"."leads"."consent_at")
);
--> statement-breakpoint
CREATE TABLE "studio"."navigation_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"parent_id" uuid,
	"icon_id" uuid,
	"area" text NOT NULL,
	"key" text NOT NULL,
	"label" text NOT NULL,
	"href" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "navigation_items_key_unique" UNIQUE("key"),
	CONSTRAINT "navigation_items_parent_check" CHECK ("studio"."navigation_items"."parent_id" <> "studio"."navigation_items"."id"),
	CONSTRAINT "navigation_items_area_check" CHECK ("studio"."navigation_items"."area" IN ('header', 'footer'))
);
--> statement-breakpoint
CREATE TABLE "studio"."site_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text DEFAULT 'primary' NOT NULL,
	"site_title" text NOT NULL,
	"default_description" text DEFAULT '' NOT NULL,
	"email" text,
	"og_asset_id" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "site_settings_key_unique" UNIQUE("key"),
	CONSTRAINT "site_settings_single_site" CHECK ("studio"."site_settings"."key" = 'primary' AND "studio"."site_settings"."version" > 0)
);
--> statement-breakpoint
ALTER TABLE "studio"."company_honors" ADD CONSTRAINT "company_honors_company_id_company_profiles_id_fk" FOREIGN KEY ("company_id") REFERENCES "studio"."company_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."company_honors" ADD CONSTRAINT "company_honors_certificate_asset_id_media_assets_id_fk" FOREIGN KEY ("certificate_asset_id") REFERENCES "studio"."media_assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."company_profiles" ADD CONSTRAINT "company_profiles_logo_asset_id_media_assets_id_fk" FOREIGN KEY ("logo_asset_id") REFERENCES "studio"."media_assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."model_assets" ADD CONSTRAINT "model_assets_media_asset_id_media_assets_id_fk" FOREIGN KEY ("media_asset_id") REFERENCES "studio"."media_assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."model_assets" ADD CONSTRAINT "model_assets_poster_asset_id_media_assets_id_fk" FOREIGN KEY ("poster_asset_id") REFERENCES "studio"."media_assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."team_members" ADD CONSTRAINT "team_members_company_id_company_profiles_id_fk" FOREIGN KEY ("company_id") REFERENCES "studio"."company_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."team_members" ADD CONSTRAINT "team_members_portrait_asset_id_media_assets_id_fk" FOREIGN KEY ("portrait_asset_id") REFERENCES "studio"."media_assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."case_studies" ADD CONSTRAINT "case_studies_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "studio"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."interactive_demos" ADD CONSTRAINT "interactive_demos_cover_asset_id_media_assets_id_fk" FOREIGN KEY ("cover_asset_id") REFERENCES "studio"."media_assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."interactive_demos" ADD CONSTRAINT "interactive_demos_technology_module_id_technology_modules_id_fk" FOREIGN KEY ("technology_module_id") REFERENCES "studio"."technology_modules"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."interactive_demos" ADD CONSTRAINT "interactive_demos_model_asset_id_model_assets_id_fk" FOREIGN KEY ("model_asset_id") REFERENCES "studio"."model_assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."project_blocks" ADD CONSTRAINT "project_blocks_media_asset_id_media_assets_id_fk" FOREIGN KEY ("media_asset_id") REFERENCES "studio"."media_assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."project_blocks" ADD CONSTRAINT "project_blocks_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "studio"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."project_categories" ADD CONSTRAINT "project_categories_icon_id_icons_id_fk" FOREIGN KEY ("icon_id") REFERENCES "studio"."icons"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."project_category_links" ADD CONSTRAINT "project_category_links_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "studio"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."project_category_links" ADD CONSTRAINT "project_category_links_category_id_project_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "studio"."project_categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."projects" ADD CONSTRAINT "projects_cover_asset_id_media_assets_id_fk" FOREIGN KEY ("cover_asset_id") REFERENCES "studio"."media_assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."service_blocks" ADD CONSTRAINT "service_blocks_media_asset_id_media_assets_id_fk" FOREIGN KEY ("media_asset_id") REFERENCES "studio"."media_assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."service_blocks" ADD CONSTRAINT "service_blocks_service_id_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "studio"."services"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."service_categories" ADD CONSTRAINT "service_categories_icon_id_icons_id_fk" FOREIGN KEY ("icon_id") REFERENCES "studio"."icons"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."services" ADD CONSTRAINT "services_cover_asset_id_media_assets_id_fk" FOREIGN KEY ("cover_asset_id") REFERENCES "studio"."media_assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."services" ADD CONSTRAINT "services_category_id_service_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "studio"."service_categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."technology_modules" ADD CONSTRAINT "technology_modules_cover_asset_id_media_assets_id_fk" FOREIGN KEY ("cover_asset_id") REFERENCES "studio"."media_assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."technology_modules" ADD CONSTRAINT "technology_modules_icon_id_icons_id_fk" FOREIGN KEY ("icon_id") REFERENCES "studio"."icons"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."user_roles" ADD CONSTRAINT "user_roles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "studio"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."user_roles" ADD CONSTRAINT "user_roles_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "studio"."roles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."user_roles" ADD CONSTRAINT "user_roles_assigned_by_users_id_fk" FOREIGN KEY ("assigned_by") REFERENCES "studio"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."ai_models" ADD CONSTRAINT "ai_models_provider_id_ai_providers_id_fk" FOREIGN KEY ("provider_id") REFERENCES "studio"."ai_providers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."ai_profile_knowledge" ADD CONSTRAINT "ai_profile_knowledge_profile_version_id_ai_profile_versions_id_fk" FOREIGN KEY ("profile_version_id") REFERENCES "studio"."ai_profile_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."ai_profile_knowledge" ADD CONSTRAINT "ai_profile_knowledge_knowledge_base_id_knowledge_bases_id_fk" FOREIGN KEY ("knowledge_base_id") REFERENCES "studio"."knowledge_bases"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."ai_profile_versions" ADD CONSTRAINT "ai_profile_versions_profile_id_ai_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "studio"."ai_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."ai_profile_versions" ADD CONSTRAINT "ai_profile_versions_model_id_ai_models_id_fk" FOREIGN KEY ("model_id") REFERENCES "studio"."ai_models"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."api_usage_logs" ADD CONSTRAINT "api_usage_logs_model_id_ai_models_id_fk" FOREIGN KEY ("model_id") REFERENCES "studio"."ai_models"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."api_usage_logs" ADD CONSTRAINT "api_usage_logs_chat_session_id_chat_sessions_id_fk" FOREIGN KEY ("chat_session_id") REFERENCES "studio"."chat_sessions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."chat_messages" ADD CONSTRAINT "chat_messages_session_id_chat_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "studio"."chat_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."chat_sessions" ADD CONSTRAINT "chat_sessions_profile_version_id_ai_profile_versions_id_fk" FOREIGN KEY ("profile_version_id") REFERENCES "studio"."ai_profile_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."chat_sessions" ADD CONSTRAINT "chat_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "studio"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."knowledge_documents" ADD CONSTRAINT "knowledge_documents_knowledge_base_id_knowledge_bases_id_fk" FOREIGN KEY ("knowledge_base_id") REFERENCES "studio"."knowledge_bases"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."knowledge_documents" ADD CONSTRAINT "knowledge_documents_source_asset_id_media_assets_id_fk" FOREIGN KEY ("source_asset_id") REFERENCES "studio"."media_assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."knowledge_jobs" ADD CONSTRAINT "knowledge_jobs_document_id_knowledge_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "studio"."knowledge_documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."audit_logs" ADD CONSTRAINT "audit_logs_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "studio"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."leads" ADD CONSTRAINT "leads_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "studio"."projects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."leads" ADD CONSTRAINT "leads_service_id_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "studio"."services"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."leads" ADD CONSTRAINT "leads_assigned_to_users_id_fk" FOREIGN KEY ("assigned_to") REFERENCES "studio"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."navigation_items" ADD CONSTRAINT "navigation_items_parent_id_navigation_items_id_fk" FOREIGN KEY ("parent_id") REFERENCES "studio"."navigation_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."navigation_items" ADD CONSTRAINT "navigation_items_icon_id_icons_id_fk" FOREIGN KEY ("icon_id") REFERENCES "studio"."icons"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."site_settings" ADD CONSTRAINT "site_settings_og_asset_id_media_assets_id_fk" FOREIGN KEY ("og_asset_id") REFERENCES "studio"."media_assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."site_settings" ADD CONSTRAINT "site_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "studio"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "company_honors_company_order_idx" ON "studio"."company_honors" USING btree ("company_id","position","id");--> statement-breakpoint
CREATE INDEX "media_assets_kind_status_idx" ON "studio"."media_assets" USING btree ("kind","status","created_at");--> statement-breakpoint
CREATE INDEX "models_published_order_idx" ON "studio"."model_assets" USING btree ("position","id") WHERE "studio"."model_assets"."status" = 'published' AND "studio"."model_assets"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "models_poster_asset_idx" ON "studio"."model_assets" USING btree ("poster_asset_id");--> statement-breakpoint
CREATE INDEX "team_members_company_order_idx" ON "studio"."team_members" USING btree ("company_id","position","id");--> statement-breakpoint
CREATE INDEX "interactive_demos_published_order_idx" ON "studio"."interactive_demos" USING btree ("position","id") WHERE "studio"."interactive_demos"."status" = 'published' AND "studio"."interactive_demos"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "interactive_demos_technology_idx" ON "studio"."interactive_demos" USING btree ("technology_module_id");--> statement-breakpoint
CREATE INDEX "interactive_demos_model_idx" ON "studio"."interactive_demos" USING btree ("model_asset_id");--> statement-breakpoint
CREATE INDEX "project_blocks_owner_order_idx" ON "studio"."project_blocks" USING btree ("project_id","position","id");--> statement-breakpoint
CREATE INDEX "project_blocks_media_idx" ON "studio"."project_blocks" USING btree ("media_asset_id");--> statement-breakpoint
CREATE INDEX "project_categories_icon_idx" ON "studio"."project_categories" USING btree ("icon_id");--> statement-breakpoint
CREATE INDEX "project_categories_order_idx" ON "studio"."project_categories" USING btree ("position","id");--> statement-breakpoint
CREATE INDEX "project_category_links_category_idx" ON "studio"."project_category_links" USING btree ("category_id","project_id");--> statement-breakpoint
CREATE INDEX "projects_published_order_idx" ON "studio"."projects" USING btree ("position","id") WHERE "studio"."projects"."status" = 'published' AND "studio"."projects"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "projects_cover_asset_idx" ON "studio"."projects" USING btree ("cover_asset_id");--> statement-breakpoint
CREATE INDEX "service_blocks_owner_order_idx" ON "studio"."service_blocks" USING btree ("service_id","position","id");--> statement-breakpoint
CREATE INDEX "service_blocks_media_idx" ON "studio"."service_blocks" USING btree ("media_asset_id");--> statement-breakpoint
CREATE INDEX "service_categories_icon_idx" ON "studio"."service_categories" USING btree ("icon_id");--> statement-breakpoint
CREATE INDEX "service_categories_order_idx" ON "studio"."service_categories" USING btree ("position","id");--> statement-breakpoint
CREATE INDEX "services_published_order_idx" ON "studio"."services" USING btree ("position","id") WHERE "studio"."services"."status" = 'published' AND "studio"."services"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "services_category_idx" ON "studio"."services" USING btree ("category_id");--> statement-breakpoint
CREATE INDEX "services_cover_asset_idx" ON "studio"."services" USING btree ("cover_asset_id");--> statement-breakpoint
CREATE INDEX "technology_modules_published_order_idx" ON "studio"."technology_modules" USING btree ("position","id") WHERE "studio"."technology_modules"."status" = 'published' AND "studio"."technology_modules"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "technology_modules_icon_idx" ON "studio"."technology_modules" USING btree ("icon_id");--> statement-breakpoint
CREATE INDEX "user_roles_role_idx" ON "studio"."user_roles" USING btree ("role_id","user_id");--> statement-breakpoint
CREATE INDEX "ai_profile_knowledge_base_idx" ON "studio"."ai_profile_knowledge" USING btree ("knowledge_base_id","profile_version_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ai_profile_versions_one_published_uq" ON "studio"."ai_profile_versions" USING btree ("profile_id") WHERE "studio"."ai_profile_versions"."status" = 'published';--> statement-breakpoint
CREATE INDEX "ai_profile_versions_model_idx" ON "studio"."ai_profile_versions" USING btree ("model_id");--> statement-breakpoint
CREATE INDEX "api_usage_model_time_idx" ON "studio"."api_usage_logs" USING btree ("model_id","created_at");--> statement-breakpoint
CREATE INDEX "api_usage_session_idx" ON "studio"."api_usage_logs" USING btree ("chat_session_id");--> statement-breakpoint
CREATE INDEX "chat_sessions_expiry_idx" ON "studio"."chat_sessions" USING btree ("expires_at","id");--> statement-breakpoint
CREATE INDEX "chat_sessions_profile_idx" ON "studio"."chat_sessions" USING btree ("profile_version_id");--> statement-breakpoint
CREATE INDEX "chat_sessions_user_idx" ON "studio"."chat_sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "knowledge_documents_base_status_idx" ON "studio"."knowledge_documents" USING btree ("knowledge_base_id","status","id");--> statement-breakpoint
CREATE INDEX "knowledge_documents_source_idx" ON "studio"."knowledge_documents" USING btree ("source_asset_id");--> statement-breakpoint
CREATE INDEX "knowledge_jobs_queue_idx" ON "studio"."knowledge_jobs" USING btree ("status","available_at","id");--> statement-breakpoint
CREATE INDEX "knowledge_jobs_document_idx" ON "studio"."knowledge_jobs" USING btree ("document_id","created_at");--> statement-breakpoint
CREATE INDEX "audit_logs_entity_time_idx" ON "studio"."audit_logs" USING btree ("entity_type","entity_id","created_at");--> statement-breakpoint
CREATE INDEX "audit_logs_actor_time_idx" ON "studio"."audit_logs" USING btree ("actor_id","created_at");--> statement-breakpoint
CREATE INDEX "audit_logs_request_idx" ON "studio"."audit_logs" USING btree ("request_id");--> statement-breakpoint
CREATE INDEX "leads_status_time_idx" ON "studio"."leads" USING btree ("status","created_at","id");--> statement-breakpoint
CREATE INDEX "leads_expiry_idx" ON "studio"."leads" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "leads_assignee_idx" ON "studio"."leads" USING btree ("assigned_to");--> statement-breakpoint
CREATE INDEX "navigation_items_area_order_idx" ON "studio"."navigation_items" USING btree ("area","enabled","position","id");--> statement-breakpoint
CREATE INDEX "navigation_items_parent_idx" ON "studio"."navigation_items" USING btree ("parent_id");--> statement-breakpoint
CREATE INDEX "navigation_items_icon_idx" ON "studio"."navigation_items" USING btree ("icon_id");