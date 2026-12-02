# 历史教学数据影响和安全切换

## 已发现的影响

工作区仍有 `/login`、`/teacher`、`/class-access`、`/admin` 和相应 API。旧 Supabase 迁移定义了 courses、lessons、classes、class_teacher_assignments、courseware、slides、slide_elements、courseware_versions、lesson_publications、publication_history、class_access_tokens、teaching_actions、profiles、login_accounts、app_sessions 和 audit_logs。课件素材、用户凭据、学生链接及 RLS 由旧系统管理。历史业务数据行数和生产用量本轮未知。本轮没有连接旧 Supabase 或执行其迁移。

企业站使用独立的 studio schema。不会自动从教案复制商业案例，也不会把旧教师或学员映射为企业角色。目标企业 `/admin` 由后续认证与后台阶段接管。

第 05 阶段完成本地代码切换。教学管理页和教学登录跳转迁至 `/teaching/admin`，旧教学管理 API 仍位于 `/api/admin/*` 并保留原权限边界。企业 API 使用 `/api/v1/admin/*`，企业 Cookie 不继承 `hm_session`。生产旧域名切换和旧库备份演练仍待验证。

## 安全切换步骤

1. 使用已授权的只读账号获取旧环境表行数、外键依赖、活跃登录和课件存储引用数量。记录仍使用的入口和业务负责人。对外报告只使用聚合值。
2. 备份旧 PostgreSQL、Supabase Auth 和课件对象，先恢复到隔离环境，验证学生链接、讲师和管理员权限、课件版本、已发布内容及引用完整性。
3. 在新的身份提供方与授权规则下建立独立企业账号。商业素材在获授权后通过显式映射、校验和、试跑及审计导入。教学与企业分别保有对象桶、角色和数据库连接。
4. 若旧系统仍被使用，先在独立域名继续运行旧应用，再把企业站 `/admin` 切换到新入口。检查 Cookie scope、重定向和共享链接。旧会话不转移权限，班级链接保留受保护入口。
5. 切换以版本和域名回退为主，保留旧库和课件素材。退役旧系统前另行确认保留期限、业务验收及备份可恢复性。

第 04 阶段在隔离 PostgreSQL 验证了迁移重跑、历史结构样本与 Phase 02 验证表的共存。真实旧系统库存、恢复演练和域名切换需旧环境授权及后续验收。
