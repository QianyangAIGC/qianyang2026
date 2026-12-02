CREATE TABLE "studio"."public_request_limits" (
	"key" text NOT NULL,
	"bucket" timestamp with time zone NOT NULL,
	"attempts" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "public_request_limits_key_bucket_pk" PRIMARY KEY("key","bucket")
);
--> statement-breakpoint
CREATE TABLE "studio"."site_setting_revisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"site_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"published" boolean DEFAULT false NOT NULL,
	"snapshot" jsonb NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "site_settings_revision_unique" UNIQUE("site_id","version")
);
--> statement-breakpoint
ALTER TABLE "studio"."leads" ALTER COLUMN "email" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "studio"."chat_sessions" ADD COLUMN "visitor_hash" text;--> statement-breakpoint
ALTER TABLE "studio"."leads" ADD COLUMN "phone" text;--> statement-breakpoint
ALTER TABLE "studio"."leads" ADD COLUMN "project_type" text;--> statement-breakpoint
ALTER TABLE "studio"."leads" ADD COLUMN "budget" text;--> statement-breakpoint
ALTER TABLE "studio"."leads" ADD COLUMN "delivery_date" text;--> statement-breakpoint
ALTER TABLE "studio"."leads" ADD COLUMN "summary" text;--> statement-breakpoint
ALTER TABLE "studio"."leads" ADD COLUMN "submission_id" uuid;--> statement-breakpoint
ALTER TABLE "studio"."leads" ADD COLUMN "submission_owner" text;--> statement-breakpoint
ALTER TABLE "studio"."site_settings" ADD COLUMN "logo_asset_id" uuid;--> statement-breakpoint
ALTER TABLE "studio"."site_settings" ADD COLUMN "favicon_asset_id" uuid;--> statement-breakpoint
ALTER TABLE "studio"."site_settings" ADD COLUMN "presentation" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "studio"."site_setting_revisions" ADD CONSTRAINT "site_setting_revisions_site_id_site_settings_id_fk" FOREIGN KEY ("site_id") REFERENCES "studio"."site_settings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."site_setting_revisions" ADD CONSTRAINT "site_setting_revisions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "studio"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "public_limits_bucket_idx" ON "studio"."public_request_limits" USING btree ("bucket");--> statement-breakpoint
ALTER TABLE "studio"."site_settings" ADD CONSTRAINT "site_settings_logo_asset_id_media_assets_id_fk" FOREIGN KEY ("logo_asset_id") REFERENCES "studio"."media_assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."site_settings" ADD CONSTRAINT "site_settings_favicon_asset_id_media_assets_id_fk" FOREIGN KEY ("favicon_asset_id") REFERENCES "studio"."media_assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chat_sessions_visitor_idx" ON "studio"."chat_sessions" USING btree ("visitor_hash","expires_at");--> statement-breakpoint
ALTER TABLE "studio"."leads" ADD CONSTRAINT "leads_submission_unique" UNIQUE("submission_owner","submission_id");
--> statement-breakpoint
INSERT INTO studio.navigation_items (area, key, label, href, position, enabled)
SELECT 'header', 'enterprise-ai-advisor', 'AI 顾问', '/assistant', 75, true
WHERE NOT EXISTS (SELECT 1 FROM studio.navigation_items WHERE area = 'header' AND href = '/assistant')
ON CONFLICT (key) DO NOTHING;
