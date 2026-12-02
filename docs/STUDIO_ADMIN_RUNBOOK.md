# 企业后台初始化与运行

企业入口为 `/admin`，登录页为 `/admin/login`。旧教学后台使用 `/teaching/admin` 和原有教学会话。两类 API 不共享认证。

## 初始化

1. 准备独立 Studio PostgreSQL，按 [数据库手册](STUDIO_DB_RUNBOOK.md) 用迁移账号运行 `npm run db:migrate`。v0.3.0 追加了管理员登录名、会话和登录限流表。
2. 配置应用账号的 `STUDIO_DATABASE_URL`、`STUDIO_APP_ENV`、`STUDIO_ADMIN_ORIGIN` 及 `STUDIO_SESSION_PEPPER`。后台来源为单个完整 origin，需包含正确端口，线上使用 HTTPS。本机开发或测试允许 HTTP 回环地址。通过密码管理器或 `node -p "require('node:crypto').randomBytes(48).toString('hex')"` 生成独立 pepper，值保存在服务端密钥配置中。不要复用教学平台的 SESSION_PEPPER。
3. 设置身份方式。PostgreSQL 模式使用 `STUDIO_AUTH_PROVIDER=postgres`，采用带随机盐的 scrypt 摘要。若使用项目既有的 Supabase Auth 密码验证模式，设置 `STUDIO_AUTH_PROVIDER=supabase`、`STUDIO_AUTH_SUPABASE_URL` 和 `STUDIO_AUTH_SUPABASE_KEY`。先在**独立**企业 Auth 项目人工创建身份，再用该邮箱和密码进行绑定。企业用户只接受已经绑定且有效的主体。
4. 在临时管理终端提供模板中的 `STUDIO_BOOTSTRAP_DATABASE_URL`、`STUDIO_BOOTSTRAP_ADMIN_USERNAME`、`STUDIO_BOOTSTRAP_ADMIN_NAME`、`STUDIO_BOOTSTRAP_ADMIN_PASSWORD`。Supabase 模式另设 `STUDIO_BOOTSTRAP_ADMIN_EMAIL`。密码至少 12 个字符，建议随机生成。运行 `npm run admin:bootstrap`，随后从运行环境移除这些临时变量。初始化拒绝覆盖现有管理员，也不提供 HTTP 初始化入口。
5. 运行 `npm run dev` 或构建后 `npm start`。在配置的 origin 打开登录页，登录后检查真实统计与作品管理。

## 应用角色

以 [数据库手册](STUDIO_DB_RUNBOOK.md) 授权内容服务另加读取 users、roles、user_roles、admin_accounts。运行账号需要 admin_sessions 和 admin_login_limits 的 SELECT、INSERT、UPDATE，具备 audit_logs INSERT，以及控制台使用的 media_assets、model_assets、knowledge_bases、ai_providers、ai_models、ai_profiles、ai_profile_versions 的 SELECT。不要给应用账号运行数据库初始化或迁移所需的 DDL 权限。PostgreSQL 初始化账号需要插入角色、用户、登录名、用户角色和审计的权限。

后台会话保存在数据库，空闲上限 8 小时、绝对上限 24 小时。HTTPS 使用 `__Host-studio_session`。撤销登入后会话、退出与角色更改均从数据库检查。定期由受控维护任务清理过期会话与已结束的限流记录。账号管理界面、MFA、密钥轮换流程和连接诊断留待后续运营能力实现。

## 验收

为隔离测试实例设置 `STUDIO_VERIFY_BASE_URL`、`STUDIO_E2E_ADMIN_USERNAME`、`STUDIO_E2E_ADMIN_PASSWORD`，运行 `npm run test:admin`。该套件会写入测试作品并执行软删除，不指向生产。浏览器验证使用 Playwright Chromium，开发机也可设置 `STUDIO_BROWSER_CHANNEL=chrome`。远程 Supabase 和 Coze 必须用实际可访问的企业项目另行验收。

如果使用本机一次性 PostgreSQL 库，先执行 `npm run build`，将新建的回环 studio_test_* 库地址填入 `STUDIO_ADMIN_TEST_DATABASE_URL`，运行 `npm run test:admin:local`。测试程序在内存生成临时登录凭据，迁移、初始化与校验结束后停止临时应用进程。数据库保留为验收证据。
