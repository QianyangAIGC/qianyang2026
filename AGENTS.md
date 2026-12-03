<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# AIGC Studio 永久开发规则

本规则适用于整个仓库。AIGC Studio 是面向企业客户、品牌方及合作伙伴的影视与数字艺术企业官网，包含商业作品、服务、技术能力、体验、3D 展厅、企业顾问和商务需求管理。工作流为 Codex 本地开发 → GitHub → Coze 编程导入与部署。

## 开始任务

1. 每次开始先读取本文件、`docs/ROADMAP.md`、`docs/PROGRESS.md` 和当前任务相关文档；检查 `git status --short`，辨认用户已有改动。
2. 产品范围读 `docs/PRD.md`；结构读 `docs/ARCHITECTURE.md`；数据库、API、视觉、部署分别读对应文档；决策读 `docs/DECISIONS.md`。
3. 写 Next.js 代码前阅读安装包 `node_modules/next/dist/docs/` 中相关指南，不以训练记忆替代当前版本说明。保留上方 Next.js 自动维护块。
4. 当前阶段只修改当前任务相关模块。不得无理由重构已验收功能，不得覆盖、删除或提交用户原有未提交工作。
5. 历史教学平台代码与旧 Phase 0/1 文档是已有工作，不代表 Studio 阶段已完成；迁移前明确路由、角色、表结构及数据影响。不得直接重用旧权限模型作为 CMS 权限。
6. 企业路线不新增课程、学生、作业、学习进度或教学问答。现有教学路由和数据按 `docs/LEGACY_TEACHING_TRANSITION.md` 独立处理。企业路由以 PRD 最新契约为准。

## 技术边界

- 模块化单体：Next.js App Router + TypeScript strict；优先 Tailwind、shadcn/ui、Motion、PostgreSQL、Drizzle、Zod、Three.js/R3F/Drei、Tiptap、Lucide。按阶段引入依赖，检查稳定发布、peerDependencies 和锁文件；不用无界 latest，不跳过依赖检查。
- `app` 层只承接页面与 HTTP；业务服务负责用例、权限和事务；repository 负责持久化；供应商 SDK 仅进入独立 adapter。具体目录见架构文档。
- AI Gateway、Storage Adapter、Knowledge Adapter、Auth Adapter、DB 连接及 Icon Registry 必须具备明确接口。平台差异通过配置和适配器解决，不散落到组件。
- 真实持久化使用数据库和对象存储；LocalStorage 只允许保存非敏感 UI 偏好，不得作为 CMS、权限、会话、知识库或生产内容数据库。
- Server Component 默认；编辑器、动效、播放器和 WebGL 按需使用 Client Component。禁止把整个页面树无理由标为客户端。

## 数据与安全

- 所有管理写入及私有读取进行服务端身份认证、能力授权、资源校验和 Zod 校验；公开咨询/聊天入口进行输入校验、限流和权限范围控制。隐藏按钮、页面重定向、proxy 不能替代 API 授权。
- 企业管理使用 `/admin` 与 `/api/v1/admin`，由独立企业会话和角色授权。每个受保护页面及 API 独立检查权限，写入校验固定后台 Origin。历史教学管理使用 `/teaching/admin` 与原 API，不共享企业凭据。
- 密钥不得进入前端、Git、响应、错误栈或审计正文。服务端模块使用 `server-only`；示例配置仅有占位值。不要读取或输出真实 `.env.local` 值。
- 开发、测试、生产数据库与存储隔离；演示数据显式标记，只写入非生产环境。缺失配置必须明确失败，不静默回退虚假数据。
- 禁止硬编码业务结果、伪造接口、虚假持久化、关闭类型/Lint/测试检查来掩盖缺失功能。
- 迁移必须版本化、可追踪，禁止在应用启动时自动执行破坏性迁移；生产写入使用最小权限数据库账号。
- Studio 使用独立 `studio` schema 和 `studio_migrations` 日志，历史 Supabase 和验证库迁移分开。生产 DDL 使用独立账号。开发种子仅允许明确配置的隔离库。
- 动态区块通过版本化 Zod Block Registry 校验。素材关联只存 `media_assets.id`，图标持久化注册键并用 `icon_id` 关联。组件从静态注册表选择，数据库内容不作为可执行程序。
- 上传校验类型、内容、体积和访问权限；第三方 iframe 只经白名单解析并重建，禁止执行任意 HTML/脚本。AI 输入与知识文档均为不可信内容。
- 配置变更、发布、删除、权限与 AI 配置变更必须审计；禁止记录密码、密钥、原始会话令牌。

## 视觉规则

- 唯一前端视觉依据为用户提供的 `docs/design/reference.webp`。细则见 `docs/DESIGN_SYSTEM.md`。只借鉴视觉语言，不复制 Verdo 品牌、Logo、环保文案和作品资产。
- 纯白页面背景（#FFFFFF）、暖色辅助表面、墨黑超大字、琥珀橙、杂志式不对称排版、留白、电影级 3D 主视觉、胶囊按钮和极简线性图标。
- 禁止紫蓝科技风、霓虹、过量渐变、发光边框、大面积毛玻璃。后台遵循同一色彩与字体体系，以可读性和操作效率优先。
- 支持键盘、可见焦点、移动端、减少动态效果、WebGL 降级及清楚的加载/空/失败状态。

## 阶段收尾

1. 统一使用 npm 和根 `package-lock.json`。执行 `npm run typecheck`、`npm run lint`、`npm test`、`npm run build`。外部服务或数据库验证需独立说明，未执行不得写成通过。
2. 不为纯文档或低影响可逆修改添加机械测试。真实业务测试优先覆盖授权、持久化、发布隔离、上传安全、AI 检索和失败路径。
3. 更新 `docs/PROGRESS.md`、`docs/CHANGELOG.md`；范围/架构变更同步更新相关文档与 `docs/DECISIONS.md`。
4. 每次结束输出六项：完成内容；新增/修改文件；实际测试与结果；未完成/无法验证项；下一阶段建议；建议 Git Commit 信息。
5. 未授权不自动提交、推送或上线；不把“文档完成”表述为“产品已实现”。关键配置和限制保持可维护、可扩展、可追踪。
