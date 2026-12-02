CREATE TABLE "studio"."media_deletions" (
	"asset_id" uuid PRIMARY KEY NOT NULL,
	"provider" text NOT NULL,
	"bucket" text NOT NULL,
	"object_key" text NOT NULL,
	"remote_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "studio"."media_embeds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"source_url" text NOT NULL,
	"mode" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "media_embeds_mode_check" CHECK ("studio"."media_embeds"."mode" IN ('iframe', 'video', 'link'))
);
--> statement-breakpoint
CREATE TABLE "studio"."media_uploads" (
	"asset_id" uuid PRIMARY KEY NOT NULL,
	"actor_id" uuid NOT NULL,
	"upload_token" uuid NOT NULL,
	"remote_id" text,
	"expires_at" timestamp with time zone NOT NULL,
	"parts" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "media_uploads_actor_token_uq" UNIQUE("actor_id","upload_token"),
	CONSTRAINT "media_uploads_parts_check" CHECK (jsonb_typeof("studio"."media_uploads"."parts") = 'object')
);
--> statement-breakpoint
ALTER TABLE "studio"."media_assets" ADD COLUMN "display_name" text;--> statement-breakpoint
ALTER TABLE "studio"."media_assets" ADD COLUMN "category" text;--> statement-breakpoint
ALTER TABLE "studio"."media_assets" ADD COLUMN "tags" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "studio"."media_uploads" ADD CONSTRAINT "media_uploads_asset_id_media_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "studio"."media_assets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."media_uploads" ADD CONSTRAINT "media_uploads_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "studio"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "media_deletions_queue_idx" ON "studio"."media_deletions" USING btree ("created_at","asset_id");--> statement-breakpoint
CREATE INDEX "media_embeds_created_idx" ON "studio"."media_embeds" USING btree ("created_at","id");--> statement-breakpoint
CREATE INDEX "media_uploads_expiry_idx" ON "studio"."media_uploads" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "media_assets_category_idx" ON "studio"."media_assets" USING btree ("category");--> statement-breakpoint
CREATE INDEX "media_assets_tags_idx" ON "studio"."media_assets" USING gin ("tags");