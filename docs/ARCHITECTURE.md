# AIGC Studio 企业架构 v0.8.2

采用现有 Next.js App Router、TypeScript、Tailwind 和 Verdo Design System。持久化沿用 PostgreSQL 和 pg 连接，新增 Drizzle ORM 管理 Studio 数据。Next.js 的 Coze 正式选型与平台配额仍待真实环境验证。

## 边界与目录

| 路径 | 职责 |
| --- | --- |
| `src/app` | 既有教学与验证入口。目标企业路由见 [PRD](PRD.md) |
| `src/features/studio-content/blocks.ts` | 版本化 Zod Block Registry，严格校验动态配置 |
| `src/lib/studio-icons.ts` | Lucide 静态白名单、键验证及安全回退 |
| `src/db/studio` | 独立 schema、Drizzle 连接工厂、显式迁移、隔离测试守卫 |
| `src/server/studio` | 项目 Content Service、站点配置读取、企业服务接口 |
| `src/server/storage` | Phase 02 已实现的本地文件与 S3 适配器 |
| `db/studio/migrations` | Drizzle 迁移 SQL 和历史快照 |
| `supabase/migrations` | 历史教学平台迁移，继续独立维护 |
| `tests/db` | 真实 PostgreSQL 迁移与行为验收 |

页面与 API 调用服务。服务负责授权、验证、并发、事务与审计。数据访问由 Drizzle 连接实施。业务代码通过 adapter 调用供应商，Coze 平台变量映射保留在平台层。

## 服务层

| 边界 | 当前实现 |
| --- | --- |
| Content Service | 已实现项目草稿创建与编辑、发布、隐藏、软删除、公开读取。编辑区块与审计同事务。项目锁和版本号防止并发覆盖 |
| Block Registry | 14 种可新建区块及旧格式读取，Zod、编辑器与公开渲染端按类型映射。结构化富文本由 Tiptap 编辑，服务端按 Schema 约束 |
| Icon Registry | 已实现静态 Lucide 映射和未知键回退，保留第 03 阶段 API 兼容 |
| Site Config Service | 网站设置与企业资料可由后台写入。公开层读取当前品牌、媒体、宣传片、联系方式及已启用一级导航 |
| Storage Adapter | Phase 06 用独立资产端口实现持久对象、8 MiB 分片、Range、授权访问和删除回收。本地与 S3/Coze 通过同一接口切换，存储与数据库无分布式事务，删除任务作为可重试的交付记录。见 [素材运行手册](STUDIO_ASSETS_RUNBOOK.md) |
| AI Gateway / Provider Adapter | 四种协议统一输出文本与使用量。服务端以密钥别名与主机绑定和 DNS 固定地址实现独立 HTTPS 出站。网关在 PostgreSQL 预留费用相关额度和并发，归档可校验的用量。后台按账号读取会话 |
| Showroom | 服务端投影公开展品和封面，详情按需启动 R3F 查看器。原始工程由独立接口鉴权并审计 |
| Capabilities | 服务、技术与体验共享 CMS 区块和媒体引用。公开体验具备独立的简报协议及额度 |
| Knowledge Adapter | PostgreSQL 全文检索和中文二字词召回。独立进程解析私有对象，队列以租约隔离并发，数据库以版本原子替换索引。检索按发布范式、知识库、文档授权和员工授权缩小范围 |
| AI Profile | 草稿、发布、停用和回滚通过范式行锁与事务更新。网关在独立系统消息内组装平台规则与范式，用用户消息传递授权引用、页面和历史问题 |
| Auth Service | 第 05 阶段实现独立企业会话和能力查询，可使用 PostgreSQL 凭据或独立 Supabase 身份。请求级 capability 校验，角色授权与旧教学隔离 |

作品继续采用版本号和事务保存。已发布项目可隐藏或撤回为草稿后编辑。公开页面请求时重新检查项目授权与素材可见性。首页精选与详情共享同一发布条件。表结构、媒体索引和部署程序见 [数据库](DATABASE.md) 和 [后台运行手册](STUDIO_ADMIN_RUNBOOK.md)。

## 迁移与部署隔离

数据库连接延迟初始化，迁移独立命令执行，应用启动和构建均不执行 DDL。迁移与应用使用不同凭据。日志单独在 `studio_migrations`，历史教学继续使用 Supabase 数据库、身份与存储边界。库存、角色迁移和旧路由切换方案见 [LEGACY_TEACHING_TRANSITION](LEGACY_TEACHING_TRANSITION.md)。运行与回滚条件见 [DEPLOYMENT](DEPLOYMENT.md)。
