# Studio 数据库运行手册

1. 准备独立的 PostgreSQL 开发、测试或生产库及账号。设置 `STUDIO_APP_ENV` 和 `STUDIO_MIGRATION_DATABASE_URL`，执行 `npm run db:migrate`。该命令不回退到应用连接。
2. 设置运行时专用 `STUDIO_DATABASE_URL`。远端环境设 `STUDIO_DATABASE_SSL=verify-full`，必要时提供 `STUDIO_DATABASE_CA`。不要在连接串添加覆盖显式 TLS 配置的参数。变量见 [.env.example](../.env.example)。
3. 按需设置隔离的 `STUDIO_SEED_DATABASE_URL`。在该库迁移后执行 `npm run db:seed:dev`。可重复运行。正式环境和 Coze 不配置种子连接串。
4. 设置 `STUDIO_APP_ENV=test` 和 `STUDIO_TEST_DATABASE_URL`，执行 `npm run test:db`。只使用可丢弃的 studio_test 或带后缀库。此命令写入验证身份和审计。共存测试先运行 `npm run db:verification:setup`，再设置 `STUDIO_TEST_LEGACY_SENTINEL=true`。

## 角色与权限

以 Studio 专用数据库 owner 执行迁移。应用主体不拥有 schema、表或迁移日志，按模块授予权限。以下示例将 studio_app 替换为已创建的运行角色。

```sql
GRANT USAGE ON SCHEMA studio TO studio_app;
GRANT SELECT, INSERT, UPDATE ON studio.projects TO studio_app;
GRANT SELECT, INSERT, DELETE ON studio.project_blocks TO studio_app;
GRANT SELECT ON studio.media_assets, studio.site_settings, studio.company_profiles,
  studio.icons, studio.navigation_items TO studio_app;
GRANT INSERT ON studio.audit_logs TO studio_app;
```

新增后台模块时按用例增加权限。项目删除为软删除，运行角色不需要 projects 的 DELETE。独立审计读取角色可以获得 SELECT。应用角色不需读取迁移日志。不要把 studio schema 暴露给浏览器直连 API。

启用第 06 阶段素材库时，在基础权限上追加以下授权。素材索引使用受外键保护的物理删除。维护进程需要相同素材表及收据和清理队列的读写权限，可独立配置数据库连接。

```sql
GRANT SELECT, INSERT, UPDATE, DELETE ON studio.media_assets, studio.media_uploads TO studio_app;
GRANT SELECT, INSERT, DELETE ON studio.media_deletions, studio.media_embeds TO studio_app;
GRANT SELECT (id, cover_asset_id) ON studio.services, studio.technology_modules, studio.interactive_demos TO studio_app;
GRANT SELECT (service_id, media_asset_id) ON studio.service_blocks TO studio_app;
GRANT SELECT (id, media_asset_id, poster_asset_id) ON studio.model_assets TO studio_app;
GRANT SELECT (id, portrait_asset_id) ON studio.team_members TO studio_app;
GRANT SELECT (id, certificate_asset_id) ON studio.company_honors TO studio_app;
GRANT SELECT (id, source_asset_id) ON studio.knowledge_documents TO studio_app;
```

启用作品分类、区块及品牌资料后，为运行角色增加以下权限。

```sql
GRANT SELECT, INSERT, UPDATE, DELETE ON studio.project_categories TO studio_app;
GRANT SELECT, INSERT, DELETE ON studio.project_category_links, studio.project_block_media TO studio_app;
GRANT INSERT, UPDATE ON studio.company_profiles TO studio_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON studio.team_members, studio.company_honors TO studio_app;
GRANT SELECT, UPDATE ON studio.site_settings, studio.navigation_items TO studio_app;
GRANT SELECT ON studio.services, studio.technology_modules, studio.model_assets TO studio_app;
```

## 上线与回退

启用第 09 至 11 阶段后，为运行角色追加相应模块表权限。上线前运行独立迁移，不需要给运行角色增加 DDL。

```sql
GRANT SELECT, INSERT, UPDATE ON studio.services, studio.technology_modules,
  studio.interactive_demos, studio.model_assets TO studio_app;
GRANT SELECT, INSERT, DELETE ON studio.service_blocks, studio.technology_blocks,
  studio.service_block_media, studio.technology_block_media, studio.project_service_links,
  studio.model_projects TO studio_app;
GRANT SELECT, INSERT, UPDATE ON studio.lab_generation_days, studio.ai_providers, studio.ai_models,
  studio.ai_gateway_runs, studio.admin_login_limits TO studio_app;
GRANT SELECT, INSERT ON studio.chat_sessions, studio.chat_messages, studio.api_usage_logs TO studio_app;
```

知识库管理角色与索引进程使用同一 Studio 数据库，索引进程可独立授权。第 12 阶段所需表权限如下。

```sql
GRANT SELECT, INSERT, UPDATE ON studio.knowledge_bases, studio.knowledge_documents,
  studio.knowledge_document_versions, studio.knowledge_jobs TO studio_app;
GRANT SELECT, INSERT, DELETE ON studio.knowledge_base_access, studio.knowledge_chunks TO studio_app;
GRANT SELECT ON studio.ai_profile_knowledge, studio.ai_profiles, studio.ai_profile_versions TO studio_app;
```

第 13 阶段后台需要写入 AI 范式及版本。迁移添加初始草稿，由迁移账号执行。

```sql
GRANT INSERT, UPDATE ON studio.ai_profiles, studio.ai_profile_versions TO studio_app;
GRANT INSERT ON studio.ai_profile_knowledge TO studio_app;
```

第 14 阶段的运行角色需要读取和保存网站快照、处理商务需求与更新限流窗口。顾问会话复用先前权限，并需要会话行锁。以下 `studio_retention` 为单独创建的定时维护角色。

```sql
GRANT SELECT, INSERT ON studio.site_setting_revisions TO studio_app;
GRANT SELECT, INSERT, UPDATE ON studio.leads, studio.public_request_limits TO studio_app;
GRANT UPDATE (updated_at) ON studio.chat_sessions TO studio_app;
GRANT USAGE ON SCHEMA studio TO studio_retention;
GRANT SELECT (expires_at), DELETE ON studio.leads TO studio_retention;
GRANT SELECT (id, visitor_hash, expires_at), DELETE ON studio.chat_sessions TO studio_retention;
GRANT SELECT (session_id, status, lease_until) ON studio.ai_gateway_runs TO studio_retention;
GRANT SELECT (bucket), DELETE ON studio.public_request_limits TO studio_retention;
```

审阅每项迁移 DDL，并在备份恢复的隔离环境演练。首个 Studio 迁移只创建新 schema 内对象。应用回退时保留新增 schema。后续收缩和清理安排独立迁移，恢复前保存新写入，避免用全库还原覆盖其他 schema。已应用 SQL 保持不变，变更生成新迁移。
