# AIGC Studio

本仓库提供 AIGC Studio 企业官网和后台，发布目标为 v1.0.0。品牌首页位于 `/`，企业后台入口为 `/admin/login`。开发模式可访问 `/design-system`。启用工程探针的隔离环境可访问 `/verification`。

使用 Node 24 和 npm 11.20.0 执行 `npm ci`。按 [.env.example](.env.example) 为本地环境配置独立 PostgreSQL 与本地素材目录，运行迁移，再执行 `npm run dev`。生产构建、启动与配置步骤见 [Coze 部署方案](docs/DEPLOYMENT.md)，实际验收记录见 [QA 报告](docs/QA_REPORT.md)。

企业数据模型与本地迁移命令见 [数据库运行手册](docs/STUDIO_DB_RUNBOOK.md)。企业页面和后台路由见 [PRD](docs/PRD.md)。

企业后台使用 `/admin`。运行数据库迁移并按 [后台运行手册](docs/STUDIO_ADMIN_RUNBOOK.md) 初始化管理员后，从 `/admin/login` 登录。旧教学管理员从原入口登录后进入 `/teaching/admin`。

素材和嵌入管理位于 `/admin/assets`。上传限额、权限、存储配置、清理和测试见 [素材库运行手册](docs/STUDIO_ASSETS_RUNBOOK.md)。

操作作品与分类见 [发布和站点设置](docs/STUDIO_BRAND_RUNBOOK.md)。

开发前先读 [AGENTS.md](AGENTS.md)、[16 阶段路线](docs/ROADMAP.md) 和 [当前进度](docs/PROGRESS.md)。

| 文档 | 说明 |
| --- | --- |
| [PRD](docs/PRD.md) | 产品范围与验收标准 |
| [ARCHITECTURE](docs/ARCHITECTURE.md) | 模块边界、依赖与工程目录规划 |
| [DATABASE](docs/DATABASE.md) | 数据模型、关联、修订与迁移 |
| [API](docs/API.md) | 已实现接口、权限契约及后续规划 |
| [DESIGN_SYSTEM](docs/DESIGN_SYSTEM.md) | 唯一 Verdo 参考图与视觉规范 |
| [DEPLOYMENT](docs/DEPLOYMENT.md) | GitHub→Coze 部署方案与待验证条件 |
| [CHANGELOG](docs/CHANGELOG.md) | 版本变更 |
| [DECISIONS](docs/DECISIONS.md) | 决策、原因及未决项 |

## 历史教学平台运行说明

### 红喵 AIGC 教学平台

独立全栈 Web 应用。当前完成 Phase 0，以及 Phase 1 的优先授课闭环：讲师工作台、结构化网页课件、自动保存/版本冲突、预览与全屏演示、按班级开放/回滚、班级 Token 链接和学生只读页面。项目未部署生产环境。

## 本地运行

1. 安装 Node.js 24 与 npm 11。
2. 复制 `.env.example` 为 `.env.local`，填写一个**开发用** Supabase 项目。
3. 使用 Supabase CLI 对开发数据库执行 `supabase/migrations` 下的迁移。
4. 在 Supabase Auth 创建首个管理员用户，并在 `profiles` 与 `login_accounts` 中写入对应管理员资料。不要在 seed 或仓库中保存正式密码。
5. 执行 `npm run dev`，访问 `http://localhost:3000/login`。

## 本地UAT验收

开发模式提供 `/dev/acceptance` 验收台；生产模式与生产构建请求该路径均返回 404。它只显示测试用户名和脱敏状态，不显示临时密码、完整学生 Token 或任何服务端密钥。

测试数据库完成迁移后，启动开发服务并执行：

```bash
npm run acceptance:reset
npm run acceptance:credentials
```

- `acceptance:reset` 只清理并重建 `uat_admin`、`uat_teacher_a`、`uat_teacher_b` 关联的测试数据。
- 随机临时密码与学生 Token 只写入被 Git 忽略的 `.local/acceptance-credentials.json`；便于人工查看的密码文件为 `.local/acceptance-credentials.txt`，其中不包含学生 Token。
- `acceptance:credentials` 只在本机终端显示临时账号密码；不要复制到聊天、工单或 Git。
- 学生入口通过开发专用重定向打开，验收台本身不展示完整 Token。

## 安全边界

- 浏览器只保存随机、不透明的 HttpOnly Session Cookie。
- 用户名到 Supabase Auth 内部邮箱的映射只在服务端查询。
- `service_role` 只允许出现在服务端环境变量中。
- 所有客户端资源 ID 均需重新进行服务端归属校验。
- 每班恰好一个主讲师；可分配多个助教。
- 学生使用匿名班级 Token 只读访问；Token 放在 URL fragment 中，不进入服务端访问日志，请求验证时只在数据库中比对哈希。
- 密码、完整 Token、Cookie 和 Authorization 不进入响应或审计日志。

## 验证

```bash
npm test
npm run typecheck
npm run lint
npm run build
```

`supabase/tests/phase0_rls.sql` 需要本地 Supabase/PostgreSQL 环境，通过 `supabase test db` 执行。没有数据库凭据时，普通测试仍会检查迁移的 RLS、安全字段和权限契约，但不能替代真实数据库策略执行。

## Phase 0 API

- `POST /api/auth/login`
- `GET /api/auth/me`
- `POST /api/auth/logout`
- `POST /api/auth/change-password`
- `GET|POST /api/admin/accounts`
- `PATCH /api/admin/accounts/:id`
- `GET|POST /api/admin/classes`
- `POST /api/admin/classes/:id/assign`
- `GET /api/teacher/classes`

管理员创建或重置密码时，密码只作为请求输入传给 Supabase Auth，不在响应中返回。

## Phase 1 优先闭环

- 讲师工作台：课程、课次、本人班级与班级分享链接。
- 编辑器：幻灯片新增、复制、删除、拖拽排序和页面模板；课件/课次标题；文本、对象存储图片、图片 URL、飞书链接、提示词与作业组件；基础主题、撤销/重做、带版本冲突保护的自动保存。
- 演示与发布：全屏演示，最后一页选择本人班级并二次确认；发布请求按班级幂等，班级进度相互独立，支持回滚；发布时锁定课件版本，后续草稿不会提前暴露给学生。
- 学生页面：原班级 Token 链接刷新后读取最新开放内容，全程只读。

Phase 1 暂未包含 PPT/PDF 转逐页背景和生产部署。对象存储上传使用 `courseware-assets` 公共只读桶，上传只能经过完成讲师所有权校验的服务端接口。
