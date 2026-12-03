# AIGC Studio 企业 API 契约 v0.8.2

新企业 API 采用 `/api/v1`。已开放后台认证、企业控制台、作品基础管理和素材库。教学和工程验证接口由现有模块维护。完整页面路由见 [PRD](PRD.md)。

## 已实现的后台接口

| 方法与路径 | 数据或权限 |
| --- | --- |
| POST `/api/v1/auth/login` | 同源 JSON，用户名和密码。成功设置 HttpOnly 会话 Cookie；失败返回脱敏错误并限流 |
| POST `/api/v1/auth/logout` | 同源，撤销当前数据库会话并清 Cookie |
| GET `/api/v1/auth/me` | 有效企业会话及后台访问权限。显示名、角色、能力列表 |
| GET `/api/v1/admin/dashboard` | 后台访问权限。作品、发布项目、素材、模型和知识库数量，AI 数据库配置状态 |
| GET `/api/v1/admin/projects` | content:read。按 q、status、page 查询，固定每页 12 条 |
| POST `/api/v1/admin/projects` | content:write。同源，新增作品草稿 |
| GET/PATCH `/api/v1/admin/projects/:id` | 草稿资料读取与编辑。PATCH 可提交分类和版本化区块，需要 expectedVersion |
| POST `/api/v1/admin/projects/:id/status` | content:publish。同源，action 取 publish、hide 或 withdraw。需要 expectedVersion |
| DELETE `/api/v1/admin/projects/:id` | content:delete。同源，软删除未发布作品；需 expectedVersion |
| GET `/api/v1/admin/media` | 默认检索已就绪图片，可按种类和权限筛选，包括工程附件和首页媒体 |
| GET/POST `/api/v1/admin/categories` | 分类读取和新增。支持排序、启停和已注册图标 |
| PATCH/DELETE `/api/v1/admin/categories/:id` | 分类维护。有作品关联的删除请求返回 409 |
| POST `/api/v1/admin/projects/validate-embed` | 内容写入权限及同源检查。规范化视频来源，不写数据库 |
| GET/PUT `/api/v1/admin/brand/:section` | site:manage，section 为 company 或 settings。PUT 检查 Origin、版本及公开素材授权 |

## 公开项目读取

| 路径 | 行为 |
| --- | --- |
| GET `/api/v1/projects` | 按 `category`、`q`、`featured=1`、`page` 读取公开发布稿 |
| GET `/api/v1/projects/:slug` | 返回授权的作品、动态区块及公开分类。未发布、未授权、隐藏或撤回返回 404 |

每条管理路由单独查会话、角色和能力。登录以来源、输入校验和数据库限流为入口，后台写入要求 Origin 与配置一致。成功响应为 data，错误含 error.code、error.message、error.requestId，均为 private, no-store。

## 素材与嵌入

企业素材管理使用 `assets:manage`，写入同时校验 Origin。素材选择器沿用 `GET /api/v1/admin/media`，支持 `kind`、`visibility`、`q`。后续表单只使用素材 ID。

| 方法与路径 | 行为 |
| --- | --- |
| GET `/api/v1/admin/assets` | q、kind、category、tag、visibility、page 筛选已就绪素材 |
| POST `/api/v1/admin/assets` | 提供 uploadToken、fileName、size、authorizedArchive，返回上传 ID、分片大小与已确认分片 |
| PUT `/api/v1/admin/assets/:id/parts/:part` | 当前管理员的上传二进制分片 |
| POST `/api/v1/admin/assets/:id/complete` | 提交对象，检查大小与内容后标记就绪 |
| GET/PATCH/DELETE `/api/v1/admin/assets/:id` | 查引用、修改元数据、删除。被引用返回 409，对象待清理返回 202 |
| GET/HEAD `/api/v1/admin/assets/:id/file` | 授权预览与下载，支持 Range。download=1 强制附件 |
| GET/HEAD `/api/v1/assets/:id` | 仅显式公开、已就绪的文件，私有素材返回 404 |
| GET/POST `/api/v1/admin/embeds` | 列出或保存规范化嵌入、独立视频、外部链接 |
| POST `/api/v1/admin/embeds/parse` | 解析与预检，不写库 |
| DELETE `/api/v1/admin/embeds/:id` | 删除独立嵌入配置 |

## 访客顾问、商务需求和站点版本

| 方法 | 路径 | 约束 |
| --- | --- | --- |
| GET | `/api/v1/assistant` | 返回已公开发布的模式和当前登录会话是否具备管理员试答权限。响应不可缓存 |
| POST | `/api/v1/assistant` | `message`、`profileKey`、可选 `sessionId`、`pagePath`、`regenerate`。返回 JSON 或 SSE |
| DELETE | `/api/v1/assistant?requestId=<uuid>` | 停止当前访客所有的生成任务 |
| POST | `/api/v1/leads` | 需要 `consent:true`、访客提交 UUID、企业、联系人、邮箱或电话、项目类型、需求和预算。日期和确认摘要可为空。返回受理 ID |
| POST | `/api/v1/leads/summary` | 接收项目类型、预算、期望日期和需求描述。通过公开项目需求分析范式整理摘要，供访客修改 |
| GET | `/api/v1/admin/leads?status=&page=1` | `leads:read`，读取当前跟进列表，每页 30 条 |
| PATCH | `/api/v1/admin/leads/[id]` | `leads:read`，带 `status` 和 `expectedAt` 修改跟进状态并审计 |
| GET / POST / PATCH | `/api/v1/admin/site-revisions` | `site:manage`，读取工作区、保存草稿、以 `{id, action, expectedVersion}` 发布或恢复 |

访客 SSE 按 `meta`、`delta`、`citations`、`cases`、`done` 顺序发送，失败时发出 `error`。公开响应仅包含会话及请求标识、正文、可公开引用和公开案例。访客写入校验固定 Origin，用签名 HttpOnly Cookie 区分访客，使用 PostgreSQL 原子限流。会话最长 24 小时，仅保存用户问题。商务摘要请求只记录调用统计。企业与站点的公开页面直接从服务端读取发布设置。

## 企业能力、展厅与网关

| 方法与路径 | 行为 |
| --- | --- |
| GET `/api/v1/services`、`/api/v1/services/:slug` | 已发布且公开授权的企业服务、区块及案例 |
| GET/POST `/api/v1/admin/capabilities/:kind` | 管理 `services`、`technology` 或 `lab` 列表及新建 |
| GET/PUT/PATCH `/api/v1/admin/capabilities/:kind/:id` | 读取、编辑或版本化发布/隐藏。发布需公开授权 |
| POST `/api/v1/lab/:slug/generate` | 公开体验专用简报 schema、固定 Origin、UTC 日次数上限。未配置返回 503 |
| GET/POST `/api/v1/admin/models` 与 GET/PUT/PATCH `/api/v1/admin/models/:id` | 展品读取、新建、编辑、发布/隐藏。按 content 能力拆分。PUT/PATCH 使用 `version` |
| GET `/api/v1/showroom/:slug/engineering` | `assets:manage`、已公开发布和单展品授权。返回私有工程文件，可 Range |
| GET/POST `/api/v1/admin/api-providers` | `ai:configure`。POST 使用 `{config, proof, apiKey?}`。GET 仅返回配置和密钥状态 |
| POST `/api/v1/admin/api-providers/connect` | 使用 `{config, apiKey?, providerId?}` 测试。返回脱敏的简短回复及有效期 10 分钟的凭证。凭证绑定账号、配置、密钥和正在编辑的供应商 |
| PUT/PATCH `/api/v1/admin/api-providers/:id` | 使用 `{config, proof, version, apiKey?}` 更新配置，或 `{action, version}` 启用、停用、设为默认 |
| POST `/api/v1/ai/chat` | `ai:configure` 与后台同源；请求为 `{message, sessionId?}`。依默认供应商设置返回 JSON 或 SSE |
| GET `/api/v1/ai/chat?sessionId=…` | 当前授权账号的有效网关会话，最近 20 条消息 |
| DELETE `/api/v1/ai/chat?requestId=…` | 停止本账号的进行中任务，对共享数据库的应用实例生效 |

展厅页直接用 Server Component 读取公开展品。网关 SSE 事件为 `meta`（requestId/sessionId/model）、`delta`（text）、`usage`（上游未报告时为 null）、`done` 或 `error`。缺少默认模型或密钥返回 503，配额或并发用完返回 429，供应商故障或超时返回脱敏错误。 [网关运行手册](STUDIO_AI_GATEWAY_RUNBOOK.md)

## 企业知识库

知识库管理要求 `knowledge:manage`，写入及检索测试另需后台同源校验。

| 方法与路径 | 行为 |
| --- | --- |
| GET/POST `/api/v1/admin/knowledge` | 知识库、文档与权限快照，或创建知识库。GET 可带 `baseId` |
| PUT `/api/v1/admin/knowledge/bases/:id` | 版本化保存范围、启停与授权账号 |
| POST `/api/v1/admin/knowledge/documents` | 登记已就绪的私有素材并按启用状态排队 |
| GET/PUT/PATCH `/api/v1/admin/knowledge/documents/:id` | 查看文档版本、更新原件及授权，或版本化启用、停用、重试、删除 |
| GET `/api/v1/admin/knowledge/documents/:id/source?version=1` | 下载指定版本的私有原件 |
| POST `/api/v1/admin/knowledge/search` | 测试公开/内部检索。支持限定知识库或发布范式，返回真实来源、版本、页码及片段 |

网关 `POST /api/v1/ai/chat` 提供可选 `profileKey`、`pagePath` 和 `sessionId`。根据发布版选择模型和知识范围，在 JSON 的 `citations` 字段或 SSE 的 `citations` 事件返回源引用。范式版本随 JSON 结果或 SSE 元数据返回。 [知识库运行手册](STUDIO_KNOWLEDGE_RUNBOOK.md)

## 企业 AI 回答范式

| 方法与路径 | 行为 |
| --- | --- |
| GET/POST `/api/v1/admin/ai-profiles` | 列出范式与可用关联项，或创建范式草稿 |
| GET/PUT `/api/v1/admin/ai-profiles/:id` | 读取版本，或使用 `expectedLatest` 与 `draft` 保存新草稿 |
| PATCH `/api/v1/admin/ai-profiles/:id` | 对 `versionId` 执行发布、停用、回滚或复制 |
| POST `/api/v1/admin/ai-profiles/:id/test` | 用 `versionId`、`message` 和可选 `pagePath` 试答，返回 JSON 文本与引用 |

接口使用 `ai:configure`。管理写入和试答同时检查后台 Origin。试答遵循同一供应商超时、预算和知识授权。 [回答范式运行手册](STUDIO_AI_PROFILES_RUNBOOK.md)

## 管理端契约

`/api/v1/admin` 下按资源包含 `company`、`team-members`、`company-honors`、`projects`、`project-categories`、`service-categories`、`services`、`technology`、`demos`、`models`、`assets`、`knowledge-bases`、`knowledge-documents`、`knowledge-jobs`、`ai-profiles`、`api-providers`、`ai-models`、`icons`、`site`、`navigation`、`leads`、`logs`。读取和写入各自校验 capability，`logs` 只读，`leads` 不公开列表。

- 内容创建需要 `content:write`。PATCH、发布和隐藏携带 `expectedVersion`。未发布内容支持管理端预览，公开端返回 404。软删除与审计同事务。
- 区块写入使用 version 1 Zod 联合类型，媒体通过 `mediaAssetId` 传递。业务开放第三方嵌入前须实现受控白名单。区块 JSON 不接收组件代码。
- 资产完成校验后可被选择。内部文件与商业工程包经独立鉴权的文件路由访问。发布内容只引用可公开读取的素材。
- 知识文件索引和删除返回 202 与任务 ID，异步更新。连接测试和配置保存都校验同源与管理权限。密钥通过写入请求提交，服务端使用 AES-256-GCM 加密。读取和审计仅报告密钥状态。
- 导航、作品分类和服务分类通过 `iconId` 绑定图标。管理员写入需核验键存在于 Lucide 注册表。
- 账号接口通过 Auth Service 绑定企业身份和角色，后台权限不从旧教学会话继承。

## 响应与安全

统一返回 `data` 与 `meta.requestId` 或 `error.code` 与 `meta.requestId`。请求无效 400/422，身份缺失 401，无权限 403，不存在/私有资源 404，版本或引用冲突 409，限流 429，上游/配置失败 502/503。分页使用排序键加 ID 的稳定游标。服务端授权、同源与 CSRF、Zod 入参校验、私有响应 no-store 及业务审计在开放路由前落实。响应与日志不含 SQL、对象键、密钥、堆栈和原始令牌。
