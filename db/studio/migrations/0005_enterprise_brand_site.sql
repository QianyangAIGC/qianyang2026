ALTER TABLE "studio"."company_profiles" ADD COLUMN "feature_asset_id" uuid;--> statement-breakpoint
ALTER TABLE "studio"."company_profiles" ADD COLUMN "capabilities" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "studio"."company_profiles" ADD COLUMN "milestones" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "studio"."company_profiles" ADD COLUMN "workflow" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "studio"."company_profiles" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "studio"."site_settings" ADD COLUMN "hero_title" text DEFAULT 'Create
Beyond
Imagination.' NOT NULL;--> statement-breakpoint
ALTER TABLE "studio"."site_settings" ADD COLUMN "hero_asset_id" uuid;--> statement-breakpoint
ALTER TABLE "studio"."site_settings" ADD COLUMN "showreel_asset_id" uuid;--> statement-breakpoint
ALTER TABLE "studio"."site_settings" ADD COLUMN "showreel_url" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "studio"."site_settings" ADD COLUMN "social_links" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "studio"."company_profiles" ADD CONSTRAINT "company_profiles_feature_asset_id_media_assets_id_fk" FOREIGN KEY ("feature_asset_id") REFERENCES "studio"."media_assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."site_settings" ADD CONSTRAINT "site_settings_hero_asset_id_media_assets_id_fk" FOREIGN KEY ("hero_asset_id") REFERENCES "studio"."media_assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."site_settings" ADD CONSTRAINT "site_settings_showreel_asset_id_media_assets_id_fk" FOREIGN KEY ("showreel_asset_id") REFERENCES "studio"."media_assets"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
INSERT INTO studio.site_settings (key, site_title, default_description)
VALUES ('primary', 'AIGC Studio', '面向品牌与商业项目的 AIGC 影视、数字艺术与虚拟制作工作室。')
ON CONFLICT (key) DO NOTHING;
--> statement-breakpoint
INSERT INTO studio.icons (registry_key, label) VALUES ('arrowUpRight', '右上箭头')
ON CONFLICT (registry_key) DO NOTHING;
--> statement-breakpoint
INSERT INTO studio.navigation_items (key, label, href, position, enabled, area, icon_id)
SELECT 'brand-' || areas.area || '-' || links.key, links.label, links.href, links.position, true, areas.area, icons.id
FROM (VALUES ('header'), ('footer')) AS areas(area)
CROSS JOIN (VALUES
  ('home', '首页', '/', 10, 'scan'),
  ('projects', '商业作品', '/projects', 20, 'film'),
  ('services', '企业服务', '/services', 30, 'layers'),
  ('technology', '技术能力', '/technology', 40, 'scan'),
  ('showroom', '3D 展厅', '/showroom', 50, 'box'),
  ('about', '企业介绍', '/about', 60, 'image'),
  ('contact', '商务咨询', '/contact', 70, 'arrowUpRight')
) AS links(key, label, href, position, icon_key)
LEFT JOIN studio.icons AS icons ON icons.registry_key = links.icon_key
WHERE NOT EXISTS (
  SELECT 1 FROM studio.navigation_items item
  WHERE item.area = areas.area AND item.href = links.href AND item.parent_id IS NULL
)
ON CONFLICT (key) DO NOTHING;
