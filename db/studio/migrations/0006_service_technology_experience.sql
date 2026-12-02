CREATE TABLE "studio"."lab_generation_days" (
	"day" date PRIMARY KEY NOT NULL,
	"attempts" integer NOT NULL,
	CONSTRAINT "lab_generation_days_attempts_check" CHECK ("studio"."lab_generation_days"."attempts" > 0)
);
--> statement-breakpoint
CREATE TABLE "studio"."service_block_media" (
	"position" integer NOT NULL,
	"asset_id" uuid NOT NULL,
	"block_id" uuid NOT NULL,
	CONSTRAINT "service_block_media_block_id_position_pk" PRIMARY KEY("block_id","position")
);
--> statement-breakpoint
CREATE TABLE "studio"."technology_block_media" (
	"position" integer NOT NULL,
	"asset_id" uuid NOT NULL,
	"block_id" uuid NOT NULL,
	CONSTRAINT "technology_block_media_block_id_position_pk" PRIMARY KEY("block_id","position")
);
--> statement-breakpoint
CREATE TABLE "studio"."technology_blocks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" "studio"."block_kind" NOT NULL,
	"schema_version" integer DEFAULT 1 NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"config" jsonb NOT NULL,
	"media_asset_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"technology_id" uuid NOT NULL,
	CONSTRAINT "technology_blocks_config_check" CHECK (jsonb_typeof("studio"."technology_blocks"."config") = 'object' AND "studio"."technology_blocks"."schema_version" > 0 AND "studio"."technology_blocks"."position" >= 0 AND (("studio"."technology_blocks"."kind"::text IN ('image', 'video', 'model', 'model_3d', 'download')) = ("studio"."technology_blocks"."media_asset_id" IS NOT NULL)))
);
--> statement-breakpoint
ALTER TABLE "studio"."service_blocks" DROP CONSTRAINT "service_blocks_config_check";--> statement-breakpoint
ALTER TABLE "studio"."interactive_demos" ADD COLUMN "public_authorized" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "studio"."interactive_demos" ADD COLUMN "primary_asset_id" uuid;--> statement-breakpoint
ALTER TABLE "studio"."interactive_demos" ADD COLUMN "secondary_asset_id" uuid;--> statement-breakpoint
ALTER TABLE "studio"."services" ADD COLUMN "public_authorized" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "studio"."services" ADD COLUMN "details" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "studio"."technology_modules" ADD COLUMN "public_authorized" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "studio"."service_block_media" ADD CONSTRAINT "service_block_media_asset_id_media_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "studio"."media_assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."service_block_media" ADD CONSTRAINT "service_block_media_block_id_service_blocks_id_fk" FOREIGN KEY ("block_id") REFERENCES "studio"."service_blocks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."technology_block_media" ADD CONSTRAINT "technology_block_media_asset_id_media_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "studio"."media_assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."technology_block_media" ADD CONSTRAINT "technology_block_media_block_id_technology_blocks_id_fk" FOREIGN KEY ("block_id") REFERENCES "studio"."technology_blocks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."technology_blocks" ADD CONSTRAINT "technology_blocks_media_asset_id_media_assets_id_fk" FOREIGN KEY ("media_asset_id") REFERENCES "studio"."media_assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."technology_blocks" ADD CONSTRAINT "technology_blocks_technology_id_technology_modules_id_fk" FOREIGN KEY ("technology_id") REFERENCES "studio"."technology_modules"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "service_block_media_asset_idx" ON "studio"."service_block_media" USING btree ("asset_id");--> statement-breakpoint
CREATE INDEX "technology_block_media_asset_idx" ON "studio"."technology_block_media" USING btree ("asset_id");--> statement-breakpoint
CREATE INDEX "technology_blocks_order_idx" ON "studio"."technology_blocks" USING btree ("technology_id","position","id");--> statement-breakpoint
CREATE INDEX "technology_blocks_asset_idx" ON "studio"."technology_blocks" USING btree ("media_asset_id");--> statement-breakpoint
ALTER TABLE "studio"."interactive_demos" ADD CONSTRAINT "interactive_demos_primary_asset_id_media_assets_id_fk" FOREIGN KEY ("primary_asset_id") REFERENCES "studio"."media_assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."interactive_demos" ADD CONSTRAINT "interactive_demos_secondary_asset_id_media_assets_id_fk" FOREIGN KEY ("secondary_asset_id") REFERENCES "studio"."media_assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "interactive_demos_primary_asset_idx" ON "studio"."interactive_demos" USING btree ("primary_asset_id");--> statement-breakpoint
CREATE INDEX "interactive_demos_secondary_asset_idx" ON "studio"."interactive_demos" USING btree ("secondary_asset_id");--> statement-breakpoint
ALTER TABLE "studio"."service_blocks" ADD CONSTRAINT "service_blocks_config_check" CHECK (jsonb_typeof("studio"."service_blocks"."config") = 'object' AND "studio"."service_blocks"."schema_version" > 0 AND "studio"."service_blocks"."position" >= 0 AND (("studio"."service_blocks"."kind"::text IN ('image', 'video', 'model', 'model_3d', 'download')) = ("studio"."service_blocks"."media_asset_id" IS NOT NULL)));
--> statement-breakpoint
UPDATE studio.services SET public_authorized = true WHERE status = 'published' AND deleted_at IS NULL;
--> statement-breakpoint
UPDATE studio.technology_modules SET public_authorized = true WHERE status = 'published' AND deleted_at IS NULL;
--> statement-breakpoint
INSERT INTO studio.services (slug, title, position) VALUES
  ('aigc-film', 'AIGC 影视制作', 10), ('brand-advertising', '品牌广告制作', 20),
  ('commercial-film', '商业宣传片', 30), ('ai-short-series', 'AI 漫剧及短剧', 40),
  ('brand-ip-animation', '品牌 IP 动画', 50), ('3d-assets', '三维建模及数字资产', 60),
  ('ue-virtual-production', 'UE 虚拟制作', 70), ('voice-and-sound', '配音及声音设计', 80),
  ('enterprise-ai', '企业 AI 技术解决方案', 90)
ON CONFLICT (slug) DO NOTHING;
--> statement-breakpoint
INSERT INTO studio.technology_modules (slug, title, position) VALUES
  ('ai-visual-generation', 'AI 视觉生成', 10), ('visual-consistency', '角色及场景一致性', 20),
  ('ai-video-generation', 'AI 视频生成', 30), ('camera-and-performance', '镜头控制及人物表演', 40),
  ('3d-modeling', '三维建模', 50), ('pbr-rendering', 'PBR 材质与渲染', 60),
  ('ue-virtual-production', 'UE 虚拟制作', 70), ('sound-design', '声音设计', 80),
  ('post-production-delivery', '影视后期及项目交付', 90)
ON CONFLICT (slug) DO NOTHING;
--> statement-breakpoint
INSERT INTO studio.navigation_items (key, label, href, position, enabled, area, icon_id)
SELECT 'brand-' || areas.area || '-lab', '互动体验', '/lab', 45, true, areas.area,
  (SELECT id FROM studio.icons WHERE registry_key = 'scan')
FROM (VALUES ('header'), ('footer')) AS areas(area)
WHERE NOT EXISTS (SELECT 1 FROM studio.navigation_items item
  WHERE item.area = areas.area AND item.href = '/lab' AND item.parent_id IS NULL)
ON CONFLICT (key) DO NOTHING;
