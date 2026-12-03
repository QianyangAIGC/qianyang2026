# 当前开发进度

更新于 2026-12-05。AIGC Studio 企业官网 v1.0.0 发布候选。

## 发布后本机修复

- 图片素材字段提供「上传素材图片」入口。JPG、PNG、WebP 和 AVIF 通过现有分片接口和文件校验入库，随后自动选用；公开用途需显式确认。隔离数据库通过品牌、素材和三视口质量验收。详见 [本轮验收记录](QA_REPORT.md#图片上传与发布分支回归)。

- 用 React Bits 示例沙发对比两个查看器。保留展厅现有查看器和工程交互，新增 Meshopt 解码，并为桌面产品展品补上接触阴影。Chrome 实测同一 GLB、自动旋转、线框、移动布局和 WebGL 回退；隔离数据库的展厅上传、发布与工程授权验收通过。对比截图统一使用同一份摄影棚 HDRI。独立加载 React Bits 预设时曾遇到外部 HDRI 请求失败。[React Bits](https://reactbits.dev/components/model-viewer) · [Wayfair Glam Velvet Sofa，CC BY 4.0](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/GlamVelvetSofa)

- 企业介绍页的团队成员区使用 SpotlightCard。读取已公开的成员、职位、简介和头像，暂无成员时展示空态。隔离 PostgreSQL 与 Chrome 验证了后台公开设置、内部成员隔离、聚光响应和商务链接。

- 核对本机 DeepSeek 配置，确认已通过连接测试、密钥已加密保存且模型已启用。通过后台将唯一已启用的 `deepseek-flash` 设为默认，并从悬浮助手的管理员试答模式收到实际 SSE 回复。Coze 环境与公开问答模式仍需另行验收。

- 公开导航中的问答入口移至右下角悬浮助手。访客问答继续使用公开发布模式，获授权管理员可选择后台默认模型试答。完整问答页与悬浮面板复用会话组件。浏览器实测输入、收起恢复、键盘焦点、访客隔离和无默认模型的错误反馈，流式显示使用测试夹具。

- 官网主导航的 AI 问答改为圆形图标入口，保留已发布导航的名称、顺序和问答链接。

- 复现本机 DNS 将官方模型域名解析到 `198.18.0.0/15`。仅内置供应商遇到此情况时通过 TLS 校验的独立 DNS 重新解析，并继续校验及固定公网 IP。自定义供应商沿用部署端 DNS。通过后台使用无效测试密钥实测请求抵达 DeepSeek 并收到认证拒绝。

- API 配置页提供预设供应商的直接连接测试。测试使用本次输入的 API Key，具备真实上游回复时显示短文本。加密主密钥仅在保存新密钥或读取已保存密钥时使用。

- API 配置支持管理员填写并加密保存 API Key。连接测试凭证与供应商配置和实际密钥绑定，读取接口只显示状态。隔离 PostgreSQL 实测加密持久化、替换及网关调用，供应商响应使用测试夹具。浏览器验证密码输入、同源权限和保存前的连接测试。Coze 环境启用需运行迁移 `0012` 并配置 `STUDIO_AI_CREDENTIAL_KEY`。

- 官网主导航接入 GooeyNav，沿用站点配置的链接、顺序和图标。在本机预览核对桌面、平板和手机布局，浏览器实测页面切换动画、键盘操作、直接访问、浏览器返回和静态降级。Coze 生产环境待验证。

- 网站采用纯白页面背景。API 管理支持五种官方服务预设和自定义模型标识，线上供应商问答需在部署环境注入密钥后验收。 本机完成 11 页 × 3 种视口的纯白背景检查，浏览器验证了预设填充、自定义模型及缺少密钥时的反馈。

- 核对企业资料、网站设置与知识全文索引。修复默认品牌读取、后台保存后的显示及公开页面标题，保留品牌别名的草稿与发布流程。品牌页浏览器回归通过。
- 后台提供 DeepSeek 官方兼容接口预设。独立 PostgreSQL 的知识解析、检索、权限和撤回测试通过。本机连接检查如实返回缺少密钥。真实 DeepSeek 问答与 Coze 环境待验证。

## 当前状态

| 阶段 | 状态 | 证据 |
| --- | --- | --- |
| 01 规划 | 完成 | 见下方历史记录 |
| 02 基础工程 | 本地完成，远程待验证 | npm、独立 PostgreSQL、文件适配器、SSR、SSE 与 GLB 已实测。GitHub Actions 已配置，尚无远程执行记录 |
| 03 视觉系统 | 完成 | 七项色彩、字体、12 列栅格、16 个公共组件，开发预览与浏览器截图通过 |
| 04 企业架构与数据库 | 本地完成 | 企业路由和服务契约、35 张表、真实 PostgreSQL 迁移与行为验证 |
| 05 企业 CMS 与身份认证 | 本地完成 | 企业后台、真实统计、作品基础管理、账号初始化与角色授权均通过隔离验收 |
| 06 企业素材与嵌入 | 本地完成，远程待验证 | `/admin/assets`、真实文件上传、权限和引用保护已接入现有 CMS |
| 07 作品 CMS 与动态区块 | 本地完成 | 真实数据库及浏览器闭环验证通过 |
| 08 品牌官网与作品前端 | 本地完成 | 三种视口、首页精选、搜索、企业介绍及宣传片通过生产构建验收 |
| 09 企业服务、技术能力与体验 | 本地完成，实时 AI 待接入 | CMS、公开页面和实际交互通过。真实生成需要供应商配置 |
| 10 3D 数字展厅 | 本地完成 | 上传含 Draco/KTX2 的动画 GLB，浏览器渲染、工程授权、移动回退和配置同步通过 |
| 11 AI Gateway 与 API 管理 | 实现完成，真实供应商验收待配置 | 四类适配器契约、真实 PostgreSQL、后台权限及未配置状态已验收。真实供应商连接测试与问答待运行 |
| 12 企业知识库与 RAG | 本地完成，外部验收待配置 | 四种文件通过真实上传与检索。Coze 索引和真实模型问答需授权环境 |
| 13 企业 AI 回答范式 | 本地验收通过，真实模型对比待配置 | 六类初始草稿，PostgreSQL 验证两套范式的上下文、模型、知识范围、发布和回滚 |
| 14 企业顾问与站点动态管理 | 本地验收通过，真实供应商和生产环境待验收 | Chrome 验证公开范式、商务需求、标题与素材发布、草稿预览和版本恢复。隔离 PostgreSQL 验证权限、流式事件和持久化 |
| 15 生产加固与质量验收 | 本地通过，生产和真实 AI 待验证 | 33 项页面视口检查、隔离数据库、全量 npm 审计和浏览器证据见 [QA 报告](QA_REPORT.md) |
| 16A 生产交付与 GitHub 版本 | 已准备生产环境模板与交付方案 | [部署方案](DEPLOYMENT.md) · [数据运行手册](PRODUCTION_DATA_RUNBOOK.md) |
| 16B Coze 生产上线 | 待实际运行 | 目标工作空间需验证数据库、储存、SSE、真实 AI、域名和调度 |

## 第 15 至 16A 阶段

质量验收使用隔离数据库、对象文件与实测 Chrome。修复导航搜索图标、首页宣传片空态和旧工程验收入口，保护后台页面并降低初始媒体请求。全量依赖审计为 0。

发布候选按实际实现配置环境变量和外部服务，使用独立的迁移、管理员初始化和备份角色。公开 Git 文件范围仅包含可审查源码、匿名测试素材及验收证据。生产服务验证与部署另行记录。

## 第 14 阶段

- `/assistant` 读取明确获公开授权的已发布范式。支持新会话、多轮、流式、取消、重新生成、Markdown、复制、来源和获授权的商业案例。作品、服务和展厅详情入口会在服务端重新校验页面授权。
- `/contact` 确认后向 PostgreSQL 保存商务需求。可由公开需求分析范式整理摘要。获授权管理员可在 `/admin/leads` 跟进，状态变更进入脱敏审计。生产需安排定时运行 `npm run public:retention`。
- `/admin/settings` 可发布品牌与首页设置、导航、精选作品、联系方式、页脚及首页 SEO。管理员能预览草稿并从历史恢复。Chrome 在生产方式启动的本地站点实测上传两张 WebP、更换标题、Logo 和主视觉、预览权限、发布可见和恢复原稿。
- `npm run typecheck`、`npm run lint`、`npm test`、`npm run build` 通过。97 项单测通过，1 项 Windows 跳过。生产依赖审计报告 0 项漏洞。
- `npm run test:db`、`npm run test:phase14:db`、`npm run test:knowledge:db` 和 `npm run test:profiles:db` 通过。真实 PostgreSQL 验证 53 张表、访客隔离、可公开引用、停止与重试、同意后幂等写入及审计、过期访客清理和版本恢复。供应商使用隔离传输夹具。
- Chrome 通过阶段 14 浏览器套件与品牌回归套件，覆盖 390px 移动顾问、范式发布、Markdown/SSE 客户端渲染、商务提交和跟进，及原有桌面、平板、手机品牌布局和宣传片。浏览器客户端 SSE 使用测试响应。
- 已运行带 `--live` 的验收入口。验收进程缺少获授权模型与服务端密钥，未调用外部供应商。Coze 上的流式转发、生产对象存储与定时保留任务待验收。

[运行手册](STUDIO_PHASE14_RUNBOOK.md) · [移动顾问截图](../artifacts/studio-phase14/assistant-mobile.png) · [网站设置截图](../artifacts/studio-phase14/site-settings.png)

## 第 13 阶段

`/admin/ai-profiles` 支持新建、编辑、复制、试答、发布、停用和回滚。每个版本独立保存配置、模型和知识库关联。OpenAI Compatible 支持动态系统消息；Coze 与 Custom HTTP 的后台选项标记限制。

- PostgreSQL 实测两套范式对同一问题使用不同模型、提示词和授权引用。覆盖当前版本会话、发布后的配置读取、历史回滚、停用和审计。供应商响应使用隔离传输夹具。
- Chrome Playwright 验证匿名拒绝、六类初始模式、草稿保存、复制、双版本试答及模型未配置时的阻止反馈。网关、知识库及迁移集成测试通过。
- 类型检查、Lint、生产构建通过。单测 97 项通过，1 项 Windows 跳过。
- 运行真实对比时，验收脚本报告缺少获授权的模型和应用密钥。未调用外部供应商。

[回答范式运行手册](STUDIO_AI_PROFILES_RUNBOOK.md) · [后台验收截图](../artifacts/studio-ai-profiles/workspace.png)

## 第 12 阶段

`/admin/knowledge` 提供八类初始知识库、自定义权限、文件管理、版本、处理进度、重试和检索测试。索引进程消费 PostgreSQL 持久任务。知识检索检查文档状态、可索引版本、知识库启用、当前账号授权和已发布范式关联。公开检索同时要求知识库公开和文档获公开引用。实际原件始终私有。

- `npm run test:db` 验证 51 张表、迁移重放、历史数据共存及外键索引。
- `npm run test:knowledge:db` 使用真实本地对象文件和 PostgreSQL 验证索引任务、公开与内部权限、停用和删除。RAG 测试在供应商协议边界使用隔离夹具，检查非指令参考片段及由数据库返回的来源引用。
- Chrome Playwright 通过真实上传 PDF、DOCX、TXT 和 Markdown，验证引用文件名和 PDF 页码、历史版本、错误重试、停用恢复、删除即时隔离，以及拒绝把知识原件改为公开。现有知识库菜单与管理权限回归通过。
- 类型检查、Lint、生产构建通过。97 项单测通过，1 项 POSIX 测试在 Windows 跳过。生产依赖审计为 0。PDF 验收文件触发 PDF.js 标准字体路径警告，实际文字与页码成功召回。
- Coze 知识库上传、状态回传、权限隔离、检索与索引撤回均未在工作空间实测。真实模型连接及回答需授权模型和密钥。当前索引采用 PostgreSQL 全文检索，图片型 PDF 需要先做 OCR。

[知识库验收截图](../artifacts/studio-knowledge/library.png) · [知识库运行手册](STUDIO_KNOWLEDGE_RUNBOOK.md)

## 第 11 阶段

`/admin/api-providers` 管理 Coze Bot、Coze Workflow、OpenAI Compatible 和 Custom HTTP。配置保存需要连接测试凭证。API Key 来自服务端环境，按准确域名绑定。服务端校验公网 IP 并固定已核验地址，拒绝重定向。网关支持后台会话、默认路由、SSE/JSON、停止与超时，并以真实 PostgreSQL 记录调用次数、租约和供应商报告的 Token 用量。

- `npm run typecheck`、`npm run lint`、`npm test`、`npm run build` 通过。单测 97 通过，Windows 跳过 1 项 POSIX 用例。生产依赖审计为 0。Next.js 固定 16.4.6，构建器使用 Webpack。
- `npm run test:db` 完成 48 张表的迁移、重跑、历史数据共存、并发与关系回归。
- `npm run test:ai:db` 通过四类协议的隔离传输验证，以及 PostgreSQL 账号隔离、额度、并发、超时、停止、切换默认模型、使用量和密钥脱敏验证。
- 管理员 Playwright 通过无权访问、条件字段、目标地址拒绝、缺少密钥和禁止未测试保存。真实供应商 E2E 已提供，因验收进程缺少获授权的模型和密钥而跳过。

[管理端配置截图](../artifacts/studio-ai-gateway/provider-config.png) · [网关运行手册](STUDIO_AI_GATEWAY_RUNBOOK.md)

## 第 10 阶段

展厅列表使用静态封面。后台管理展品、封面、视频、归一化相机与热点、预设光照、材质资料、工程参数及商业作品。详情按需启动 Three.js/R3F/Drei 查看器。授权原始工程通过独立接口校验私有文件、展品和企业账号。

- Playwright 上传包含 Draco 几何和 KTX2 纹理的双动画 GLB、WebP、WebM 及私有 OBJ。验证真实模型渲染、HDRI 请求、旋转、缩放、相机复位、动画切换与暂停、线框、材质、部件、热点和全屏。
- 验证移动 WebGL 2 禁用、模型网络失败的静态回退。隐藏展品后公开详情及专用下载失效。后台更改默认背景、环境光和工程授权后重新发布，前台应用了更新。

[展厅列表](../artifacts/studio-showroom/listing.png) · [实时查看器](../artifacts/studio-showroom/detail.png) · [移动端回退](../artifacts/studio-showroom/mobile-fallback.png) · [展厅运行手册](STUDIO_SHOWROOM_RUNBOOK.md)

## 第 09 阶段

企业服务和技术能力支持发布、排序及动态区块。Experience Lab 支持实际对比滑块、GLB 查看、制作流程、曝光参数、授权第三方嵌入和实时镜头构思。

- Playwright 通过服务和技术内容发布、关联案例、区块和体验控件读取，覆盖隐藏和公开 API 404。已上传体验图片和 GLB，隔离桩用于第三方 iframe 外部内容。
- PostgreSQL 原子预留 UTC 每日生成次数。未配置的公开体验明确返回 503。实时付费生成的外部 API 待环境配置后复验。

[服务详情](../artifacts/studio-capabilities/service.png) · [技术能力](../artifacts/studio-capabilities/technology.png) · [移动端体验](../artifacts/studio-capabilities/lab-mobile.png)

## 第 08 阶段

首页采用七个内容区域。复用阶段 03 的组件和既有视觉变量，以原创透明石雕和虚拟摄影棚作为品牌样片。作品中心支持关键词、动态分类、精选、分页及动态详情。企业信息、导航、首页媒体、宣传片、邮箱及社交链接由后台管理。没有公开授权的团队条目不会进入前台。

| 核验 | 实际结果 |
| --- | --- |
| 生产构建 | `npm run typecheck`、`npm run lint`、`npm test`、`npm run build` 通过。97 项单测通过，Windows 跳过 1 项 |
| 视觉和响应式 | Chrome 1440、820、390px 检查通过。桌面与平板的标题在主视觉左侧，三尺寸页面无横向溢出 |
| 首页及作品前端 | 实测授权发布后精选出现，按技术标签搜索，并通过动态详情读取视频、富文本、图集、3D 与参数。隐藏后精选移除，详情和公开 API 返回 404 |
| 企业内容及媒体 | PostgreSQL 保存导航、企业资料、流程与邮箱。验证未公开团队条目隔离、首页 GLB 渲染及真实 WebM 在宣传片弹窗内播放 |

实际截图 [1440px 首页](../artifacts/studio-brand/desktop.png) · [820px 首页](../artifacts/studio-brand/tablet.png) · [390px 首页](../artifacts/studio-brand/mobile.png) · [发布后精选](../artifacts/studio-project-cms/featured.png) · [作品详情](../artifacts/studio-project-cms/public.png) · [企业介绍](../artifacts/studio-brand/about.png)。

正式宣传片、团队、资质、荣誉、合作客户和商务联系方式等由业务方录入并确认公开。Coze 部署及远程 CI 待真实环境运行。下一阶段继续完善展厅管理和 3D 工程详情。 [官网运行手册](STUDIO_BRAND_RUNBOOK.md)

## 第 07 阶段

`/admin/categories` 提供 11 项数据库初始分类、增删改、排序、启停和图标。作品字段、公开授权与客户授权分别持久化。14 种区块支持编辑、复制、折叠、排序、预览和发布，既有 `text`、`quote`、`model` 格式继续读取。图集和对比图通过关联外键保护。

真实 PostgreSQL 17.12 的迁移、重复执行、42 张表、历史数据共存、事务 CRUD 和查询索引测试通过。浏览器验证覆盖封面及模型上传、白名单 iframe 规范化、富文本编辑、图集、工程参数、拖拽、发布、隐藏和撤回。已发布作品保留版本号冲突检查，公开页面过滤未授权客户名及私有素材。阶段 05 后台回归 3 项、阶段 06 素材回归 2 项通过。

## 第 06 阶段

`/admin/assets` 支持批量分片上传、进度与重试，预览、下载、搜索、分类、标签、更名和引用查询。上传默认私有，工程附件始终私有。作品表单继续使用统一素材选择器。PostgreSQL 新增三张表和素材元数据字段，删除采用真实外键与持久对象清理队列。

嵌入库支持哔哩哔哩、YouTube、Sketchfab、Vimeo，保存服务端规范化配置，支持独立视频链接和外部打开。文件上限、运行配置和验证命令见 [素材库运行手册](STUDIO_ASSETS_RUNBOOK.md)。

| 核验 | 实际结果 |
| --- | --- |
| 常规门禁 | 类型检查、Lint 和 Next.js 生产构建通过。现有单测 97 项通过，Windows 跳过 1 项 |
| PostgreSQL 17.12 | 隔离数据库创建 41 张 Studio 表，既有迁移日志重跑、历史 schema 并存、CRUD、外键和查询索引通过 |
| 资产浏览器验收 | 2 项通过。真实上传 WebP、WebM、WAV、GLB、TXT。9 MiB WAV 中断后复用已确认分片。图片、视频元数据和 GLB 实际显示。校验器拒绝伪装成 PNG 的内容 |
| 权限和一致性 | 匿名读取私有素材失败，设为公开后返回原始文件字节。Range 与附件下载通过。重新登录后索引仍在。作品封面选择器保存了引用，删除被引用素材返回 409。删除无引用素材后，PostgreSQL 就绪索引与实际对象键和字节数一致 |
| 嵌入和界面 | 验证 iframe 规范化、沙盒属性、危险输入拒绝及外部链接降级。企业后台回归 3 项通过，素材页 360px 无页面横向溢出 |
| 部署追踪 | 检查 64 个 Next.js 文件追踪清单，未列入 `.local` 或本地环境变量文件 |

截图 [桌面素材库](../artifacts/studio-assets/library.png) 和 [手机素材库](../artifacts/studio-assets/mobile.png)。

Coze 原生桶和独立 S3 兼容桶仍需目标环境实测。下一阶段在商业作品、服务和分类 CMS 延用统一素材选择器。展厅、知识库、网站设置和区块编辑在对应阶段接入。

## 第 05 阶段

企业后台已接管 `/admin`，登录为 `/admin/login`。旧教学管理页移至 `/teaching/admin`，原教学 API、数据和认证继续沿用。15 个后台菜单均可访问，企业控制台与作品工作区已实现，另外 13 项显示待开发。沿用现有设计变量，新增后台布局和公共组件。

作品支持创建、编辑基础字段和封面、查询、发布、隐藏及软删除。项目编辑保留既有区块。控制台基于 PostgreSQL 查询作品、发布项目、媒体、3D、知识库和 AI 配置状态。首次管理员初始化见 [后台运行手册](STUDIO_ADMIN_RUNBOOK.md)。

| 核验 | 实际结果 |
| --- | --- |
| 类型检查、Lint、构建 | `npm run typecheck`、`npm run lint`、`npm run build` 通过 |
| 既有测试与迁移 | 97 项单测通过，Windows 跳过一项。真实 PostgreSQL 17.12 和 38 张表的迁移、重跑与 CRUD 回归通过，重复管理员初始化被拒绝 |
| 认证与权限 | 生产构建的 Playwright 测试通过。匿名页面跳转、各管理 API 拒绝匿名请求、旧教学 Cookie 拒绝、外域写入拒绝、错误密码反馈、退出后原 Cookie 重放拒绝 |
| 角色生效 | 实测现有会话的读取角色保留列表权限，写入返回 403。停用账号后会话返回 401 |
| CMS 与统计 | 浏览器用真实素材索引创建并编辑作品，发布、隐藏、取消与确认删除通过，控制台统计与 PostgreSQL 独立查询及发布后的变化一致 |
| 响应式 | 1440px 桌面与 360px 手机通过。手机菜单包含全部 15 项，页面无横向溢出 |

截图：[桌面控制台](../artifacts/studio-admin/desktop.png)、[作品管理](../artifacts/studio-admin/projects.png)、[手机控制台](../artifacts/studio-admin/mobile.png)。独立企业 Supabase Auth、线上 HTTPS 会话、GitHub Actions 远程与 Coze 暂未实测。第 06 阶段推进素材上传、访问授权和对象生命周期。

## 第 04 阶段

产品方向调整为 AIGC 影视与数字艺术企业官网。企业路由以 [PRD](PRD.md) 为准。区块、图标、对象存储、AI、知识、身份和站点配置的边界见 [架构](ARCHITECTURE.md)。旧教学并存方案见 [历史切换](LEGACY_TEACHING_TRANSITION.md)。

实现工作位于 `src/db/studio`、`src/server/studio`、`src/features/studio-content`、`db/studio/migrations`，以及迁移、种子及数据库测试。采用单独 schema 与迁移日志，含作品、商业案例、服务、技术、3D、企业信息、身份、顾问、知识与商务线索等 35 张表。项目基础生命周期和公开站点读取已实现，完整 CMS 与业务页面仍是后续工作。ER 关系见 [DATABASE](DATABASE.md)。

实际本地验收使用隔离 PostgreSQL 17.12。历史 Supabase 迁移和数据没有写入操作，Coze 集成和生产连接未验证。本阶段没有执行第 05 阶段认证和后台实施。

| 核验 | 实际结果 |
| --- | --- |
| `npm run db:migrate` 和 `npm run test:db` | 通过。全空库应用两条迁移，首版 schema 升级后保留 Phase 02 验证表和历史样本。重复执行没有新增迁移记录。实际创建 35 张表 |
| 数据行为 | 真实项目 CRUD、软删除、双写并发冲突、公开读取、私有素材拦截及审计通过 |
| 约束与索引 | PostgreSQL FK、CHECK、唯一约束与级联清理通过。EXPLAIN 使用公开作品排序索引 |
| 最小权限 | 受限 PostgreSQL 角色允许项目写入与审计追加，拒绝 DDL、审计改写、硬删除项目及读取迁移日志 |
| 开发种子 | 本地接连执行两次得到单一草稿。模拟生产环境执行被拒绝 |
| 常规检查 | 独立目录 `npm ci`、类型检查、Lint、Next.js 生产构建通过。97 项现有测试通过，Windows 跳过 1 项 POSIX 符号链接测试 |
| 回归 | Phase 02 PostgreSQL 持久化与本地文件适配器再次通过。公开站点配置投影、未启用导航和不安全 URL 过滤通过。文档本地链接及新增迁移作用域通过 |

下一阶段建议按 [历史切换](LEGACY_TEACHING_TRANSITION.md) 先核对企业后台路由归属，再引入企业 Auth Service、角色分配、验收账号与端到端权限测试。

## 第 02–03 阶段验证

| 检查 | 结果 |
| --- | --- |
| 安装、类型检查、Lint、构建 | 独立目录 `npm ci`、`npm run typecheck`、`npm run lint`、`npm run build` 均通过。Node 26.13.1、npm 11.20.0 |
| 自动化测试 | 13 个文件，97 项通过。1 项 Windows 跳过，为 POSIX 符号链接测试 |
| 本地集成 | PostgreSQL 17.12 提交后读取与清理通过。本地文件写入、重新实例化读取与清理通过 |
| HTTP smoke | 9 项通过，包括首页、动态请求、鉴权、环境标记、数据库、存储、分段 SSE 和 GLB 文件 |
| 浏览器工程验证 | 2 项通过。Chrome 实际渲染 GLB，移动首页无横向溢出 |
| 浏览器设计验证 | 4 项通过。1440、768、360px 无横向溢出，图片正常、减少动态生效，测试期间无浏览器错误。分类、搜索、表单语义、键盘弹窗与焦点返回通过 |
| 生产模式边界 | `npm start` 实测根页与健康检查 200。预览页、环境探针及 SSE 探针 404 |
| 视觉及对比 | 已查看三种设备截图。正文墨黑和背景 15.09:1，辅助正文与背景 6.31:1 |

预览截图 [桌面](../artifacts/design-system/desktop.png)、[平板](../artifacts/design-system/tablet.png)、[手机](../artifacts/design-system/mobile.png)。设计预览仅在开发模式提供。石灰岩图为样片。

## 待验证与下一步

未配置目标 GitHub remote 或 Coze 工作空间，尚无远程 CI、原生存储或 Coze 流式代理实测。外部 S3 适配器已实现，真实对象服务往返与权限待验证。Next.js 仍为候选框架。Coze 实测步骤见 [工程验证](PHASE_02_VALIDATION.md)。npm 提示现有 ESLint 9 版本已停止支持，升级候选待后续验证。

## 第 01 阶段历史记录

## 当前完成内容

- 已检查仓库、脚本、历史架构与 Next.js 本地指南，保留框架自动规则。
- 已建立永久规则及 PRD、架构、DB、API、设计系统、Coze 部署方案、16 阶段路线、进度/变更/决策文档。
- 已接收并归档唯一 Verdo 参考图，记录视觉转译、禁止项、响应式、可访问性及 3D 预算。
- 已规划 AI Gateway、Storage/Knowledge/Auth Adapter、DB factory、Icon Registry 和模块化单体目录。
- 已区分历史教学平台与目标 Studio CMS；未改业务代码、依赖版本、迁移或真实服务配置。

## 阶段状态

| 阶段 | 状态 | 备注 |
| --- | --- | --- |
| 01 | 完成（文档与规划） | 既有检查通过；未扩展业务范围 |
| 02–16 | 当时待开始 | 当前状态以上表为准 |

## 本轮验证

| 检查 | 状态 | 说明 |
| --- | --- | --- |
| 类型检查 | 通过，exit 0 | `pnpm typecheck`，tsc --noEmit |
| Lint | 通过，exit 0 | `pnpm lint`，无诊断输出 |
| 自动化测试 | 通过，exit 0 | `pnpm test`；12 个测试文件、87 项测试通过；属于现有教学平台基线 |
| 构建 | 通过，exit 0 | `pnpm build`；Next 16.3.0 编译、TypeScript、22/22 静态页面生成通过，动态路由正常列出 |
| 文档链接/阶段数/规则保留 | 通过 | Node 内联检查 12 份规则/入口/规划文档：无断链，01–16 连续且不重复，Next 自动块恰好一份 |
| 参考图 | 通过 | 归档文件 SHA-256 与来源一致，值见 DESIGN_SYSTEM |
| 差异与环境文件忽略 | 通过 | `git diff --check -- AGENTS.md README.md .gitignore`；真实 .env.local 被忽略，.env.example 可跟踪 |
| DB/存储/模型/Coze | 未执行 | 未进行真实外部服务集成验证；构建自动加载本机环境，不展示其值 |

文档检查首次尝试使用 Python，但该命令在本机不可用；随后使用现有 Node 完成同等检查并通过，未添加依赖。Git 提示 LF/CRLF 自动转换，不影响本轮检查；未修改全局 Git 配置。既有检查通过不证明 Studio 新业务或真实服务集成通过。

## 本轮文件清单

- 修改：根 `AGENTS.md`、`README.md`、`.gitignore`（后两者保留本轮前已有内容/改动）。
- 新增：`docs/PRD.md`、`ARCHITECTURE.md`、`DATABASE.md`、`API.md`、`DESIGN_SYSTEM.md`、`DEPLOYMENT.md`、`ROADMAP.md`、`PROGRESS.md`、`CHANGELOG.md`、`DECISIONS.md`。
- 新增设计参考：`docs/references/verdo-reference.webp`。已有 `.env.example` 内容未修改，仅通过忽略例外变为可跟踪；不包含真实凭据。
- 未执行 Git 提交、推送、生产部署或数据库迁移。建议提交信息：`docs: initialize AIGC Studio architecture and development rules`。提交时按范围逐项选取，避免混入历史工作。

## 已有工作与限制

本轮开始前已有大量修改/未跟踪文件：教学平台页面、API、服务、迁移、测试、scripts、spikes、docs 和 artifacts。工作区非干净；本轮只修改规则/文档入口并新增规划文档及设计参考，不回退用户代码。README 中保留历史运行说明。

本机 Node v26.13.1、pnpm 11.25.0，manifest 声明 pnpm 11.16.0。完整目标依赖未引入，稳定版本组合与 Coze 兼容性待第 02 阶段起逐组核验。现有 Supabase RLS/课件机制不能自动满足 Studio 的 admin/editor 权限与发布版本模型。

未完成：所有 Studio 新业务模块、Drizzle schema/迁移、真实 adapter、3D Hero、正式品牌与作品内容、真实生产部署。未验证：外部数据库/对象存储/模型、pgvector、任务调度和多实例缓存失效。官方部署资料只用于方案设计。

## 下一步

进入第 02 阶段：盘点既有教学平台保留/共存/迁移清单；处理 `/admin` 与首页冲突；固定 Node/pnpm 和 CI；验证 Coze 最小 SSR 运行、服务端环境配置与外部服务连通能力。完整业务实现继续按 ROADMAP 分阶段推进。
