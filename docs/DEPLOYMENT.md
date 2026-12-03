# AIGC Studio 生产交付与 Coze 部署

当前交付目标为 `v1.0.0`。本地验收证据见 [QA 报告](QA_REPORT.md)。Coze 工作空间、生产备份、真实模型和站点域名需要各自在目标环境验收。

## 1. 发布来源与 GitHub 导入

1. 从发布分支取得候选提交。核对 GitHub 的分支和 `v1.0.0` 指向同一个提交，保存其完整 SHA、测试结果和迁移版本。后续更新使用新分支或 PR 与新版本标签，保留已发布历史。
2. 在扣子编程选择导入 GitHub 项目，授权团队指定的仓库访问范围，选择发布分支或平台提供的对应版本。导入后比对完整 SHA 或源码快照与锁文件。没有对应提交选择时，先把经审查的发布分支导入到单独的预览项目。 [Coze GitHub 导入指南](https://docs.coze.cn/guides_import_from_github)
3. 预览项目与正式项目分别使用独立 PostgreSQL、对象桶、身份配置及密钥。先完成预览验收，再由发布负责人在 Coze 选择已核验版本部署。核对后台权限和日志中的构建命令、监听端口及数据库目标。 [Coze 网页部署](https://docs.coze.cn/guides_deploy_vibe_web)

## 2. Node 构建和启动

仓库锁定 npm 11.20.0。Node 推荐使用 `.nvmrc` 所列的 24 LTS 系列，`package.json` 声明支持 `>=22.12.0 <27`，本轮使用 Node 26.13.1 作本地验收。Coze 项目的版本与端口以该工作空间生成的部署配置和启动日志为准。当前官方说明将端口、构建命令列为可查看的高级设置。 [Coze 网页部署配置](https://docs.coze.cn/guides_deploy_vibe_web)

```sh
npm ci
npm run lint
npm run typecheck
npm run test
npm run build
npm start
```

部署为 Next.js Node 服务。构建在源码根目录运行，保留 `.next`、`public` 和 Node 运行依赖。构建会生成 Draco 和 Basis 解码器，并校验生产追踪清单中的本机文件。部署产物应保留解码器及环境贴图。服务监听平台注入的端口。自主运行时可以显式执行 `npm start -- --hostname 0.0.0.0 --port 3000`。站点配置、会话、内容和资产由 PostgreSQL 与对象存储读取。Web 启动流程不做迁移、种子写入或管理员初始化。

## 3. 环境变量

用 [.env.example](../.env.example) 的实际变量名配置。Coze 的开发和生产变量分开配置，变更生产变量后按平台流程重新部署。平台系统变量由集成提供。将密钥放在 Coze 生产 Secrets 或受管密钥服务中，并使用平台的静态加密、访问控制与轮换机制。 [Coze 环境变量](https://docs.coze.cn/guides_environment_variables)

| 环节 | 变量或配置位置 |
| --- | --- |
| 应用和域名 | `STUDIO_APP_ENV=production`、`STUDIO_PLATFORM=coze`、`STUDIO_ENABLE_PROBES=false`、`STUDIO_PUBLIC_ORIGIN`、`STUDIO_ADMIN_ORIGIN`。Origin 填完整 HTTPS 来源，无末尾斜线，有子域时分别填写 |
| PostgreSQL | `STUDIO_DATABASE_URL`、`STUDIO_DATABASE_SSL=verify-full`、可选 `STUDIO_DATABASE_CA`。Web 使用非 DDL 应用账号 |
| 身份与签名 | `STUDIO_AUTH_PROVIDER=postgres`、`STUDIO_SESSION_PEPPER`。同环境内所有实例共享 Pepper。选择独立企业 Supabase 时再设置 `STUDIO_AUTH_SUPABASE_URL` 和 `STUDIO_AUTH_SUPABASE_KEY` |
| S3 私有桶 | `STUDIO_ASSET_STORAGE_PROVIDER=s3`、`STUDIO_STORAGE_PROVIDER=s3`、`STUDIO_STORAGE_ENDPOINT`、`STUDIO_STORAGE_REGION`、`STUDIO_STORAGE_BUCKET`、`STUDIO_STORAGE_ACCESS_KEY`、`STUDIO_STORAGE_SECRET_KEY`、按服务要求设置 `STUDIO_STORAGE_FORCE_PATH_STYLE` |
| Coze 原生存储 | `STUDIO_ASSET_STORAGE_PROVIDER=coze`。确认工作空间注入桶和端点。配置实际支持的 `STUDIO_COZE_STORAGE_TOKEN_FILE` 或 `STUDIO_COZE_STORAGE_TOKEN`。应用适配器和受管服务联调通过后选用此模式 |
| 企业 AI | 后台保存 API Key 需先运行迁移 `0012` 并设置 `STUDIO_AI_CREDENTIAL_KEY`（Base64 编码的 32 字节随机值）。也可直接注入 `STUDIO_AI_KEY_OPENAI`、`STUDIO_AI_KEY_GEMINI`、`STUDIO_AI_KEY_QWEN`、`STUDIO_AI_KEY_MISTRAL`、`STUDIO_AI_KEY_DEEPSEEK`、`STUDIO_AI_KEY_COZE` 或按需定义的 `STUDIO_AI_KEY_*`。自定义别名以 `STUDIO_AI_KEY_HOSTS` 绑定准确域名 |
| 体验室 | 可选 `STUDIO_LAB_ORIGIN`、`STUDIO_LAB_OPENAI_MODEL`、`STUDIO_LAB_OPENAI_API_KEY`、`STUDIO_LAB_DAILY_LIMIT` |
| 知识与维护 | 知识索引服务复用 PostgreSQL 和持久对象存储。生产 DDL、首次管理员及数据清理由独立环境注入迁移、初始化和保留连接 |

AI API Key 保存于服务端环境变量，数据库中只有别名。Pepper 用于签名与哈希。项目没有独立的配置加密密钥变量，供应商凭据的静态加密由部署密钥管理负责。货币预算在供应商端设置并监控，站内按调用量、并发和 Token 约束成本。

## 4. 数据库、存储与初始化

1. 首选可控制备份和网络访问的受管 PostgreSQL。为 Web、迁移、管理初始化、维护分别授予必需权限。配置完成后，用独立任务设置 `STUDIO_MIGRATION_DATABASE_URL` 与 TLS，执行 `npm run db:migrate`，核对 `studio_migrations.applied` 已包含 `0011_enterprise_advisor_and_site`。 [数据库权限](STUDIO_DB_RUNBOOK.md)
2. 使用 Coze 托管 PostgreSQL 时，先验证自定义 schema、扩展、TLS、连接数、角色授权和迁移机制。在平台部署设置里关闭开发数据复制，避免把测试记录带到生产。自行连接外部库时，将数据库管理交给独立迁移脚本。 [Coze 数据库](https://docs.coze.cn/guides_integrate_database)
3. 使用生产私有桶，开启版本记录、静态加密和受控备份。以授权账号测试分片成功与重试、视频 Range、隐藏后的匿名拒绝和服务重启后持久化。Coze 文档列出部署应用的上传约束，Studio 的实际分片还需走该工作空间的生产代理实测。 [对象存储](https://docs.coze.cn/guides_integrate_storage) · [平台配额](https://docs.coze.cn/guides_vibe_coding_limit)
4. 在独立任务中临时注入 `STUDIO_BOOTSTRAP_DATABASE_URL`、`STUDIO_BOOTSTRAP_ADMIN_USERNAME`、`STUDIO_BOOTSTRAP_ADMIN_NAME`、`STUDIO_BOOTSTRAP_ADMIN_PASSWORD`。企业 Supabase 模式额外绑定企业账号邮箱。执行 `npm run admin:bootstrap` 后移除初始化变量，通过 `/admin/login` 完成初始登录。已有管理员沿用已审核身份。 [管理员初始化](STUDIO_ADMIN_RUNBOOK.md)
5. 发布前按照 [生产备份与恢复](PRODUCTION_DATA_RUNBOOK.md) 验收数据库和对象一致性。开发种子和探针写入仅在隔离环境执行。

## 5. AI、知识库与内容发布

1. 在 `/admin/api-providers` 输入供应商协议、模型 ID、密钥别名和调用额度。执行真实连接测试，再启用模型。从预览域验证实时输出、首个片段、取消、超时及用量。 [AI 网关](STUDIO_AI_GATEWAY_RUNBOOK.md)
2. 用共享数据库和对象存储启动独立 `npm run knowledge:worker -- --watch`，也可以由可靠调度器定期运行该命令的一次性模式。以公开和内部文档分别验证索引、引用及撤回。Coze 若无经验证的后台执行环境，使用独立 worker。 [知识库运行手册](STUDIO_KNOWLEDGE_RUNBOOK.md)
3. 在 `/admin/ai-profiles` 关联已启用的模型与授权知识，显式勾选对外展示后发布。品牌内容从 `/admin/settings` 草稿预览后发布，作品、服务和展厅逐条核对授权。网站首页、导航与选中内容由数据库驱动。 [内容发布运行手册](STUDIO_PHASE14_RUNBOOK.md)
4. 由调度器执行资产回收 `npm run assets:maintenance` 和到期数据清理 `npm run public:retention`。记录运行状态、处理量及失败情况。

## 6. 域名、发布检验与版本更新

1. 在 Coze 使用平台提供的预览或默认域名验收。需要自定义域名时，按 Coze 界面配置备案、DNS 和 HTTPS。确认公开与管理 Origin、认证 Cookie、SEO 与跨页链接匹配最终域名。 [Coze 自定义域名](https://docs.coze.cn/guides_configure_custom_domain)
2. 部署后从目标网段实测 `/api/health`、首页、登录与退出、匿名权限、发布与隐藏、上传及重启、知识引用、SSE 和商务响应。同时检查数据库连接数、队列运行、错误率与供应商用量。将测试标记的内容清理操作留给已授权的隔离测试流程。
3. 后续先用新 SHA 更新预览，完成针对性验证和必要迁移，再在 Coze 创建新部署。失败时切回已验证的应用版本，核对回退的环境变量仍指向正确生产服务。数据库恢复按数据手册独立处理。 [Coze 部署回滚](https://docs.coze.cn/guides_deployment_history)

Coze 的实际 Node 运行版本、出站网络、托管存储和数据库权限、SSE 代理行为、后台调度、域名和生产恢复仍待目标工作空间验收。平台文档属于配置依据，验收状态以实际日志和功能记录为准。
