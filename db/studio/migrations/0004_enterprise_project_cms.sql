ALTER TYPE "studio"."block_kind" ADD VALUE 'rich_text';--> statement-breakpoint
ALTER TYPE "studio"."block_kind" ADD VALUE 'heading';--> statement-breakpoint
ALTER TYPE "studio"."block_kind" ADD VALUE 'gallery';--> statement-breakpoint
ALTER TYPE "studio"."block_kind" ADD VALUE 'video_embed';--> statement-breakpoint
ALTER TYPE "studio"."block_kind" ADD VALUE 'model_3d';--> statement-breakpoint
ALTER TYPE "studio"."block_kind" ADD VALUE 'comparison';--> statement-breakpoint
ALTER TYPE "studio"."block_kind" ADD VALUE 'workflow';--> statement-breakpoint
ALTER TYPE "studio"."block_kind" ADD VALUE 'specification';--> statement-breakpoint
ALTER TYPE "studio"."block_kind" ADD VALUE 'code';--> statement-breakpoint
ALTER TYPE "studio"."block_kind" ADD VALUE 'external_link';--> statement-breakpoint
ALTER TYPE "studio"."block_kind" ADD VALUE 'divider';--> statement-breakpoint
CREATE TABLE "studio"."project_block_media" (
	"block_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"asset_id" uuid NOT NULL,
	CONSTRAINT "project_block_media_block_id_position_pk" PRIMARY KEY("block_id","position")
);
--> statement-breakpoint
ALTER TABLE "studio"."project_blocks" DROP CONSTRAINT "project_blocks_config_check";--> statement-breakpoint
ALTER TABLE "studio"."projects" ADD COLUMN "english_title" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "studio"."projects" ADD COLUMN "customer_name" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "studio"."projects" ADD COLUMN "customer_public" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "studio"."projects" ADD COLUMN "public_authorized" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "studio"."projects" ADD COLUMN "production_date" date;--> statement-breakpoint
ALTER TABLE "studio"."projects" ADD COLUMN "tools" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "studio"."projects" ADD COLUMN "project_role" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "studio"."projects" ADD COLUMN "tags" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "studio"."projects" ADD COLUMN "featured" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "studio"."project_block_media" ADD CONSTRAINT "project_block_media_block_id_project_blocks_id_fk" FOREIGN KEY ("block_id") REFERENCES "studio"."project_blocks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."project_block_media" ADD CONSTRAINT "project_block_media_asset_id_media_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "studio"."media_assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "project_block_media_asset_idx" ON "studio"."project_block_media" USING btree ("asset_id");--> statement-breakpoint
ALTER TABLE "studio"."project_blocks" ADD CONSTRAINT "project_blocks_config_check" CHECK (jsonb_typeof("studio"."project_blocks"."config") = 'object' AND "studio"."project_blocks"."schema_version" > 0 AND "studio"."project_blocks"."position" >= 0 AND (("studio"."project_blocks"."kind"::text IN ('image', 'video', 'model', 'model_3d', 'download')) = ("studio"."project_blocks"."media_asset_id" IS NOT NULL)));
--> statement-breakpoint
INSERT INTO studio.icons (registry_key, label) VALUES
  ('film', '影视'), ('layers', '图层'), ('box', '立方体'), ('image', '图片'), ('scan', '扫描框')
ON CONFLICT (registry_key) DO NOTHING;
--> statement-breakpoint
INSERT INTO studio.project_categories (slug, name, position, icon_id)
SELECT defaults.slug, defaults.name, defaults.position, icons.id
FROM (VALUES
  ('aigc-film', 'AIGC影视', 10, 'film'),
  ('brand-tvc', '品牌TVC', 20, 'film'),
  ('commercial-promo', '商业宣传片', 30, 'film'),
  ('ai-comic-drama', 'AI漫剧', 40, 'layers'),
  ('ai-short-drama', 'AI短剧', 50, 'film'),
  ('brand-ip-animation', '品牌IP动画', 60, 'layers'),
  ('3d-modeling', '3D建模', 70, 'box'),
  ('ue-project', 'UE工程', 80, 'box'),
  ('digital-visual-design', '数字视觉设计', 90, 'image'),
  ('sound-design', '声音设计', 100, 'layers'),
  ('ai-solutions', 'AI技术解决方案', 110, 'scan')
) AS defaults(slug, name, position, icon_key)
JOIN studio.icons AS icons ON icons.registry_key = defaults.icon_key
WHERE NOT EXISTS (SELECT 1 FROM studio.project_categories AS current_category WHERE current_category.name = defaults.name)
ON CONFLICT (slug) DO NOTHING;
