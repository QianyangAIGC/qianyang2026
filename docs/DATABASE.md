# PostgreSQL 企业数据模型 v0.8.2

Studio 使用独立 `studio` schema。表由 [Drizzle schema](../src/db/studio/schema.ts) 导出，迁移日志为 `studio_migrations.applied`。Phase 02 验证使用 `studio_verification`，历史 Supabase 教学表、身份和存储保持其现有 schema。

## 实体与约束

| 领域 | 表与关系 |
| --- | --- |
| 企业 | company_profiles 单站点企业资料。team_members、company_honors 以 company_id 关联 |
| 作品 | projects ↔ project_categories 多对多，连接表 project_category_links。project_blocks 保存有序区块。project_block_media 保存图集与对比图的有序真实外键。case_studies 对作品 0..1 |
| 服务 | services N:1 service_categories，service_blocks 和 service_block_media 保存区块及素材引用。project_service_links 关联作品与服务 |
| 技术 | technology_modules → technology_blocks → technology_block_media。interactive_demos 可关联技术模块和独立素材。lab_generation_days 原子预留每日生成次数 |
| 素材 | media_assets 为统一对象索引，provider + bucket + object_key 唯一，增加显示名称、分类、标签。media_uploads 记录账号、幂等上传令牌及分片，media_deletions 记录事务后的对象清理。作品、服务、模型、知识及设置使用 FK。media_embeds 保存规范化外部地址与类型 |
| 3D | model_assets 保存渲染、视频、封面、原始工程外键及发布配置。model_projects 多对多关联展品与作品 |
| 权限 | users 以 provider + subject 唯一标识，roles 以稳定键管理。user_roles 连接用户与角色。admin_accounts 保存登录名及可选 scrypt 摘要。admin_sessions 仅持久化 HMAC 摘要和会话时限，admin_login_limits 记录共享登录限流窗口 |
| 知识 | knowledge_bases → knowledge_documents → knowledge_document_versions → knowledge_chunks。知识库通过 knowledge_base_access 绑定授权账号。私有原件由版本记录引用，knowledge_jobs 用任务租约与状态治理索引 |
| AI | ai_providers → ai_models。ai_profiles → ai_profile_versions。版本保存名称、图标、提示词、回答配置和示例，经 ai_profile_knowledge 关联知识库。每范式最多一个发布版本，回滚版本保留来源外键 |
| 对话 | chat_sessions 固定范式修订，通过企业账号或访客 HMAC 摘要归属，并有 24 小时访问期。chat_messages 以 sequence 排序。ai_gateway_runs 保存 UTC 配额、租约和停止标记，api_usage_logs 保存脱敏结果、时长和上游报告的 Token |
| 配置 | site_settings 关联 Hero、宣传片、Logo、favicon 和分享图。site_setting_revisions 关联站点和操作人，保存 Zod 校验的 JSONB 快照。navigation_items 使用 icon_id 与可选父级。company_profiles 管理企业责任主体、能力、流程和历程 |
| 运营 | leads 记录联系信息、项目参数、确认摘要和同意时间，通过 `submission_owner + submission_id` 幂等约束。public_request_limits 用 `key + bucket` 记录共享额度。audit_logs 记录 actor、requestId、对象和脱敏动作 |

目前有 53 张表。内容主键为 UUID，多对多连接使用复合主键。作品状态为 `draft/published/hidden`。公开读取同时检查 `public_authorized`，客户名称独立检查 `customer_public`，撤回为草稿会重置发布时间。新增字段与路线迁移保留历史数据，旧发布状态仍需要独立公开授权。

迁移 `0012` 在 `ai_providers` 新增可空的 `encrypted_api_key`。密文使用 AES-256-GCM，绑定供应商记录、协议和目标地址。历史记录继续读取原环境变量引用。

## ER 关系

```mermaid
erDiagram
    COMPANY_PROFILES ||--o{ TEAM_MEMBERS : contains
    COMPANY_PROFILES ||--o{ COMPANY_HONORS : contains
    ICONS o|--o{ NAVIGATION_ITEMS : decorates
    ICONS o|--o{ PROJECT_CATEGORIES : decorates
    ICONS o|--o{ SERVICE_CATEGORIES : decorates
    PROJECTS ||--o{ PROJECT_CATEGORY_LINKS : groups
    PROJECT_CATEGORIES ||--o{ PROJECT_CATEGORY_LINKS : classifies
    PROJECTS ||--o{ PROJECT_BLOCKS : owns
    PROJECT_BLOCKS ||--o{ PROJECT_BLOCK_MEDIA : orders
    MEDIA_ASSETS ||--o{ PROJECT_BLOCK_MEDIA : appears
    PROJECTS ||--o| CASE_STUDIES : describes
    SERVICE_CATEGORIES o|--o{ SERVICES : groups
    SERVICES ||--o{ SERVICE_BLOCKS : owns
    SERVICE_BLOCKS ||--o{ SERVICE_BLOCK_MEDIA : orders
    MEDIA_ASSETS ||--o{ SERVICE_BLOCK_MEDIA : appears
    PROJECTS ||--o{ PROJECT_SERVICE_LINKS : features
    SERVICES ||--o{ PROJECT_SERVICE_LINKS : relates
    TECHNOLOGY_MODULES o|--o{ INTERACTIVE_DEMOS : presents
    TECHNOLOGY_MODULES ||--o{ TECHNOLOGY_BLOCKS : owns
    TECHNOLOGY_BLOCKS ||--o{ TECHNOLOGY_BLOCK_MEDIA : orders
    MEDIA_ASSETS ||--o{ TECHNOLOGY_BLOCK_MEDIA : appears
    MODEL_ASSETS o|--o{ INTERACTIVE_DEMOS : powers
    MEDIA_ASSETS ||--o| MODEL_ASSETS : source
    MODEL_ASSETS ||--o{ MODEL_PROJECTS : relates
    PROJECTS ||--o{ MODEL_PROJECTS : describes
    MEDIA_ASSETS o|--o{ PROJECT_BLOCKS : appears
    MEDIA_ASSETS o|--o{ SERVICE_BLOCKS : appears
    MEDIA_ASSETS ||--o{ KNOWLEDGE_DOCUMENTS : source
    USERS ||--o{ USER_ROLES : holds
    ROLES ||--o{ USER_ROLES : grants
    USERS ||--o| ADMIN_ACCOUNTS : signs_in
    USERS ||--o{ ADMIN_SESSIONS : establishes
    KNOWLEDGE_BASES ||--o{ KNOWLEDGE_DOCUMENTS : contains
    KNOWLEDGE_DOCUMENTS ||--o{ KNOWLEDGE_JOBS : queues
    KNOWLEDGE_DOCUMENTS ||--o{ KNOWLEDGE_DOCUMENT_VERSIONS : versions
    KNOWLEDGE_DOCUMENT_VERSIONS ||--o{ KNOWLEDGE_CHUNKS : indexes
    MEDIA_ASSETS ||--o{ KNOWLEDGE_DOCUMENT_VERSIONS : stores
    KNOWLEDGE_BASES ||--o{ KNOWLEDGE_BASE_ACCESS : restricts
    USERS ||--o{ KNOWLEDGE_BASE_ACCESS : receives
    AI_PROVIDERS ||--o{ AI_MODELS : supplies
    AI_MODELS ||--o{ AI_PROFILE_VERSIONS : runs
    AI_PROFILES ||--o{ AI_PROFILE_VERSIONS : versions
    AI_PROFILE_VERSIONS ||--o{ AI_PROFILE_KNOWLEDGE : authorizes
    KNOWLEDGE_BASES ||--o{ AI_PROFILE_KNOWLEDGE : scopes
    AI_PROFILE_VERSIONS o|--o{ CHAT_SESSIONS : pins
    CHAT_SESSIONS ||--o{ CHAT_MESSAGES : contains
    AI_MODELS ||--o{ API_USAGE_LOGS : meters
    AI_PROVIDERS ||--o{ AI_GATEWAY_RUNS : reserves
    AI_MODELS ||--o{ AI_GATEWAY_RUNS : routes
    CHAT_SESSIONS o|--o{ AI_GATEWAY_RUNS : owns
    CHAT_SESSIONS o|--o{ API_USAGE_LOGS : attributes
    SITE_SETTINGS ||--o{ SITE_SETTING_REVISIONS : records
    USERS o|--o{ SITE_SETTING_REVISIONS : creates
    USERS o|--o{ AUDIT_LOGS : acts
    USERS o|--o{ LEADS : manages
    PROJECTS o|--o{ LEADS : refers
    SERVICES o|--o{ LEADS : refers
```

索引覆盖公开发布排序、区块父级排序、分类反查、队列、业务线索、会话过期与审计。孤立关联和被引用素材删除由 FK 限制，作品连表及区块等从属数据随受控物理清理级联。对象授权流程以可见性、状态和业务关系为准。

## 迁移与运行

- `npm run db:generate -- --name <migration>` 生成 SQL 与快照。人工检查每个差异后方可应用。禁用生产 push、自动启动 DDL 及 destructive down migration。
- `npm run db:migrate` 读取显式 `STUDIO_MIGRATION_DATABASE_URL`。使用 DDL 账号和独立连接锁，避免迁移竞争。运行时使用 `STUDIO_DATABASE_URL`，与迁移账号分离。生产强制 TLS 证书验证。
- 部署时给应用角色 Studio schema USAGE，按启用能力授予具体表 SELECT/INSERT/UPDATE/DELETE。审计追加只需 INSERT，有审计权限的读取服务可单独授予 SELECT。应用账号不应持有 Studio 或迁移日志的所有权、DDL 权限或旧教学角色。详情见 [迁移说明](STUDIO_DB_RUNBOOK.md)。
- `npm run db:seed:dev` 需要显式 `STUDIO_SEED_DATABASE_URL`，允许本地/测试且库名需为 studio_dev 或 studio_test，可带后缀。示例标记为 demo，业务默认草稿。迁移不写演示数据。
- `npm run test:db` 只针对显式隔离 `STUDIO_TEST_DATABASE_URL`，包括迁移重跑、CRUD、并发版本、非法资产及区块检查、FK/唯一性/级联和 EXPLAIN。
- pgvector、密钥托管、内容发布修订、对象删除作业与审计轮换待后续实现。管理员初始化、凭据与生产权限见 [后台运行手册](STUDIO_ADMIN_RUNBOOK.md)。
