ALTER TABLE "studio"."ai_profile_versions" ALTER COLUMN "model_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "studio"."ai_profile_versions" ADD COLUMN "name" text;--> statement-breakpoint
ALTER TABLE "studio"."ai_profile_versions" ADD COLUMN "icon_id" uuid;--> statement-breakpoint
ALTER TABLE "studio"."ai_profile_versions" ADD COLUMN "restored_from_id" uuid;--> statement-breakpoint
ALTER TABLE "studio"."ai_profile_versions" ADD CONSTRAINT "ai_profile_versions_icon_id_icons_id_fk" FOREIGN KEY ("icon_id") REFERENCES "studio"."icons"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."ai_profile_versions" ADD CONSTRAINT "ai_profile_versions_restored_from_fk" FOREIGN KEY ("restored_from_id") REFERENCES "studio"."ai_profile_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio"."ai_profile_versions" ADD CONSTRAINT "ai_profile_versions_model_required" CHECK ("studio"."ai_profile_versions"."status" <> 'published' OR "studio"."ai_profile_versions"."model_id" IS NOT NULL);
--> statement-breakpoint
INSERT INTO studio.icons (registry_key, label) VALUES
  ('scan', '介绍'), ('arrowUpRight', '商务'), ('film', '案例'), ('layers', '技术'), ('search', '需求'), ('box', '方案')
ON CONFLICT (registry_key) DO NOTHING;
--> statement-breakpoint
WITH templates(key, name, english_name, icon_key, role, structure, welcome, question) AS (
  VALUES
    ('company-introduction', '企业智能介绍', 'Company Introduction', 'scan', '向企业客户介绍工作室及已公开能力。', '简介、已核实能力、下一步', '您好，我可以介绍工作室和已公开业务。', '你们提供哪些服务？'),
    ('business-advisor', '商务合作顾问', 'Business Advisor', 'arrowUpRight', '协助客户梳理合作需求与沟通方式。', '合作方向、所需信息、后续沟通', '您好，我可以协助梳理合作需求。', '发起项目合作需要准备什么？'),
    ('case-recommendations', '商业案例推荐', 'Case Recommendations', 'film', '依据获准引用的案例资料给出推荐。', '需求匹配、已公开案例、适配原因', '您好，我可以按需求查找可引用案例。', '有哪些适合品牌宣传的案例？'),
    ('technical-advisor', '企业技术顾问', 'Technical Advisor', 'layers', '向企业客户解释制作技术、约束及选型。', '技术建议、适用条件、待确认事项', '您好，我可以说明制作技术与选型。', '如何选择适合项目的制作流程？'),
    ('requirements-analysis', '项目需求分析', 'Project Requirements Analysis', 'search', '协助客户提炼目标、范围及验收需求。', '需求摘要、待确认条件、建议下一步', '您好，我可以协助分析项目需求。', '如何梳理项目的交付要求？'),
    ('proposal-assistant', '初步方案助手', 'Proposal Assistant', 'box', '以明确假设给出供沟通的初步方案。', '目标、建议方案、假设、待确认事项', '您好，我可以协助构思初步方案。', '可以给出项目方案的框架吗？')
), created AS (
  INSERT INTO studio.ai_profiles (key, name) SELECT key, name FROM templates
  ON CONFLICT (key) DO NOTHING RETURNING id, key
)
INSERT INTO studio.ai_profile_versions (profile_id, version, name, icon_id, system_prompt, response_format)
SELECT created.id, 1, templates.name, icons.id, templates.role,
  jsonb_build_object('englishName', templates.english_name, 'role', templates.role, 'structure', templates.structure,
    'style', '专业、简洁、商务化。', 'welcome', templates.welcome, 'questions', jsonb_build_array(templates.question))
FROM created JOIN templates USING (key) JOIN studio.icons AS icons ON icons.registry_key = templates.icon_key;
