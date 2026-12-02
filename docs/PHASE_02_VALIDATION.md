# 第 02 阶段本地验证与 Coze 实测

在既有仓库内保留 Next.js App Router 和 TypeScript。根路由现在是最小验证入口，`/login`、`/admin`、`/teacher`、旧 API 和 Supabase 迁移继续供教学平台使用。Studio 验证 SQL 使用独立 `studio_verification` schema，Studio 正式账号、数据和路由另行设计。根目录的 `db/` 保存验证 SQL，应用模块继续位于 `src/`。

## 本地命令

```bash
npm ci
npm run lint
npm run typecheck
npm test
npm run build
npm run dev
```

`/api/health` 仅报告进程存活，`/api/verification/dynamic` 每次生成新请求编号。验证面板位于 `/verification`，GLB 页面位于 `/verification/glb`。生产默认关闭涉及服务的探针。隔离环境设置 `STUDIO_APP_ENV=local` 或 `test`、`STUDIO_ENABLE_PROBES=true`，在本机生成随机 32 字节十六进制令牌并配置 `STUDIO_PROBE_TOKEN`。设置任意非敏感测试标记 `STUDIO_ENV_SENTINEL`。应用只返回标记存在的布尔值。

使用专用 PostgreSQL，配置 `STUDIO_DATABASE_URL`。本地回环隔离实例可设 `STUDIO_DATABASE_SSL=disable`，远端使用 `verify-full`。连接串不携带 sslmode 或证书查询参数。需要自定义根证书时设 `STUDIO_DATABASE_CA`。运行 `npm run db:verification:setup` 创建验证表。应用角色只需要该 schema 的 USAGE 与测试表的 SELECT、INSERT、DELETE。探针写入、提交后读取并清理单条测试记录。

本地存储设置 `STUDIO_STORAGE_PROVIDER=local` 与 `STUDIO_LOCAL_STORAGE_DIR=.local/studio-storage`。Coze 隔离环境配置标准 S3 适配器，使用隔离私有桶并给 `studio-verification/` 前缀的写入、读取、删除权限。实际厂商与原生协议需分别验证。模板见 [.env.example](../.env.example)。

`npm run test:integration` 直接验证 DB 与存储。测试已启动的 HTTP 服务时，在 shell 中配置同一令牌及 `STUDIO_VERIFY_BASE_URL`，运行 `npm run test:smoke`。它校验请求级 SSR、无授权拒绝、环境变量、DB 与存储以及 SSE 分段抵达。浏览器验证用 `npx playwright install chromium` 和 `npm run test:e2e`。开发预览用 `npm run test:design`。

## 人工导入

1. 审查未提交文件，保留 Git 历史并确认待提交代码与旧测试所需文件完整。建立或选择已有 GitHub 私有仓库。当前没有 remote 时执行 `git remote add origin <仓库地址>`。以审查后的分支提交并推送，用 GitHub Actions 查阅结果。
2. 以项目所有者身份进入 Coze 工作空间，通过「导入 → GitHub 导入」选择仓库与目标提交。核对导入产物保留 SSR、根 npm 锁文件和项目规则。终端记录 `node --version`、`npm --version`、实际安装日志、构建日志和启动命令、监听地址与端口。期望 npm ci、npm run build、npm start，Next 支持启动进程注入 PORT 或传入 -p。平台实际值取自部署详情与日志。
3. 在隔离预览环境设置 `STUDIO_APP_ENV=staging`、`STUDIO_PLATFORM=coze` 及探针配置。连接测试 PostgreSQL 和 S3 兼容存储，手工准备验证表。若使用 Coze 自带服务，从集成页面或平台生成的代码确认实际凭据与接口，再实现相应 adapter。
4. 对预览 URL 执行 smoke。必要时取得隔离发布 URL 再验证其代理链，在 HTTPS 上用 curl 无缓冲模式请求 `/api/verification/sse?seconds=100`，用授权头传递测试令牌。记录首帧、tick 间隔、是否持续越过 90 秒无数据超时窗口、退出和客户端取消行为。持续心跳的测试无法证明代理不存在最大总时限。
5. 在选定隔离存储验证小对象、私有访问、实用大小和超限拒绝。部署页面记录实例上的上传限制。完成后关闭探针并撤销隔离凭据。保留提交 SHA、环境类型、日期和脱敏证据，再更新正式选型状态。

## 官方资料核对

| 项目 | 官方已描述 | 待 Coze 实测 |
| --- | --- | --- |
| 导入 | 支持 GitHub 导入及仓库关联 | 工作空间授权、实际提交、Actions 状态 |
| 运行 | 部署详情显示构建指令和端口 | 实际 Node/npm、构建启动与端口值、公开 SSR |
| PostgreSQL | 原生服务使用 PostgreSQL，开发与生产独立 | 连接协议、TLS、真实 DML、重启持久化 |
| 对象存储 | 内置单文件最大 200MB，开发与生产分桶 | 原生协议、S3 服务连通与权限、直传 |
| 上传 | 对话区 20MB/文件；发布应用上传请求上限 16MB | 反代、分片大小、对象真正的服务商上限 |
| SSE | 文档说明无数据 HTTP 连接最长 90 秒 | 网页代理是否分段刷新、断线、心跳与超时 |

资料：[GitHub 导入](https://docs.coze.cn/guides_import_from_github)、[数据库](https://docs.coze.cn/guides_integrate_database)、[对象存储](https://docs.coze.cn/guides_integrate_storage)、[环境变量](https://docs.coze.cn/guides_environment_variables)、[配额](https://docs.coze.cn/guides_vibe_coding_limit)、[网页部署](https://docs.coze.cn/guides_deploy_vibe_web)。

本轮没有目标远程仓库或已配置的 Coze 工作空间。两地待实测，Next.js 仍为候选框架。
