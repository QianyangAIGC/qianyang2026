CREATE TABLE "studio"."model_projects" (
	"model_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	CONSTRAINT "model_projects_model_id_project_id_pk" PRIMARY KEY("model_id","project_id")
);
--> statement-breakpoint
ALTER TABLE "studio"."model_assets" ADD COLUMN "preview_video_id" uuid;--> statement-breakpoint
ALTER TABLE "studio"."model_assets" ADD COLUMN "engineering_asset_id" uuid;--> statement-breakpoint
ALTER TABLE "studio"."model_assets" ADD COLUMN "category" text DEFAULT 'prop' NOT NULL;--> statement-breakpoint
ALTER TABLE "studio"."model_assets" ADD COLUMN "software" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "studio"."model_assets" ADD COLUMN "face_count" integer;--> statement-breakpoint
ALTER TABLE "studio"."model_assets" ADD COLUMN "material_notes" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "studio"."model_assets" ADD COLUMN "parameters" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "studio"."model_assets" ADD COLUMN "viewer_settings" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "studio"."model_assets" ADD COLUMN "public_authorized" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "studio"."model_assets" ADD COLUMN "engineering_download" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "studio"."model_projects" ADD CONSTRAINT "model_projects_model_id_model_assets_id_fk" FOREIGN KEY ("model_id") REFERENCES "studio"."model_assets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."model_projects" ADD CONSTRAINT "model_projects_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "studio"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "model_projects_project_idx" ON "studio"."model_projects" USING btree ("project_id");--> statement-breakpoint
ALTER TABLE "studio"."model_assets" ADD CONSTRAINT "model_assets_preview_video_id_media_assets_id_fk" FOREIGN KEY ("preview_video_id") REFERENCES "studio"."media_assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."model_assets" ADD CONSTRAINT "model_assets_engineering_asset_id_media_assets_id_fk" FOREIGN KEY ("engineering_asset_id") REFERENCES "studio"."media_assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "models_video_asset_idx" ON "studio"."model_assets" USING btree ("preview_video_id");--> statement-breakpoint
CREATE INDEX "models_engineering_asset_idx" ON "studio"."model_assets" USING btree ("engineering_asset_id");--> statement-breakpoint
CREATE INDEX "models_category_idx" ON "studio"."model_assets" USING btree ("category","position","id");
--> statement-breakpoint
UPDATE studio.model_assets SET category = 'ue' WHERE format = 'ue_package';
--> statement-breakpoint
UPDATE studio.model_assets AS model SET public_authorized = true
FROM studio.media_assets AS asset
WHERE model.media_asset_id = asset.id AND model.status = 'published' AND model.deleted_at IS NULL
  AND asset.kind = 'model' AND asset.status = 'ready' AND asset.visibility = 'public' AND asset.deleted_at IS NULL;
