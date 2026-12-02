# Phase 0 验收报告

验收日期：2026-08-11

结论：代码级验收通过；真实 Supabase 数据库验收待执行。当前机器没有 Supabase CLI、Docker、PostgreSQL 客户端或开发数据库凭据，因此不能把迁移实跑、RLS 越权和 Auth/Session 端到端场景标记为已验证。

## 本轮修复

- 首次登录及管理员重置密码后，服务端强制进入改密流程；未改密 Session 调用其他受保护接口返回 `PASSWORD_CHANGE_REQUIRED`（403）。
- 新增改密页面，改密成功后撤销全部 Session 并要求重新登录。
- 退出登录检查 Session 撤销写入结果，避免数据库写入失败时假报退出成功。
- 管理员只能停用或重置 `teacher` 角色，不能通过讲师接口操作管理员。
- 管理员界面补齐讲师停用、密码重置、主讲师和助教绑定。
- `login_accounts` 不再向任何 authenticated 数据库角色开放，用户名到内部邮箱的映射仅由服务端读取。
- 发布 RLS 同时检查班级分配和课次所有权。
- 修复 `actions_insert` 策略重复执行冲突。
- 密码重置、首次改密状态和 Session 撤销改为数据库事务函数。
- 审计元数据递归过滤密码、Token、Cookie、Authorization、service_role 和内部邮箱。

## 权限矩阵

| 操作 | Admin | Teacher | 未改密用户 | 未登录/学生 Token |
| --- | --- | --- | --- | --- |
| 创建、停用、重置讲师 | 允许 | 403 | 403 | 401 |
| 创建班级、绑定主讲师/助教 | 允许 | 403 | 403 | 401 |
| 查看全部账号和班级 | 允许 | 403 | 403 | 401 |
| 查看本人被分配班级 | 允许 | 仅本人分配 | 403 | 不适用 |
| 使用其他讲师 classId | 允许 | 403 | 403 | 不适用 |
| 修改本人密码 | 允许 | 允许 | 仅允许此操作和会话自检 | 401 |
| 读取内部邮箱映射 | 仅服务端 | 禁止 | 禁止 | 禁止 |
| 读取/写入 Session、审计日志 | 仅服务端 | 禁止 | 禁止 | 禁止 |

## Phase 0 表与 RLS

| 表 | RLS | authenticated 策略 |
| --- | --- | --- |
| profiles | ENABLE + FORCE | 本人/管理员读取；管理员写入 |
| login_accounts | ENABLE + FORCE | 无，服务端专用 |
| courses | ENABLE + FORCE | owner 或管理员 |
| class_types | ENABLE + FORCE | owner 或管理员 |
| classes | ENABLE + FORCE | 分配讲师/管理员读取；管理员写入 |
| class_teacher_assignments | ENABLE + FORCE | 本人/管理员读取；管理员写入 |
| lessons | ENABLE + FORCE | owner 或管理员 |
| courseware | ENABLE + FORCE | owner 或管理员 |
| slides | ENABLE + FORCE | 沿课件 owner 校验 |
| slide_elements | ENABLE + FORCE | 沿幻灯片、课件 owner 校验 |
| lesson_publications | ENABLE + FORCE | 班级分配 + 课次 owner，或管理员 |
| class_access_tokens | ENABLE + FORCE | 班级分配；创建者必须为当前用户 |
| teaching_actions | ENABLE + FORCE | 本人/管理员读取；本人写入 |
| app_sessions | ENABLE + FORCE | 无，服务端专用 |
| audit_logs | ENABLE + FORCE | 无，服务端专用 |

当前 Phase 1 迁移新增的 `courseware_versions` 和 `publication_history` 也已启用 ENABLE + FORCE RLS，但不属于本次功能验收范围。

## 自动化结果

- Vitest：8 个文件、51 个测试全部通过。
- TypeScript：通过。
- ESLint：通过。
- Next.js 生产构建：通过。
- 本地页面探测：`/login` 200、`/change-password` 200；未登录访问 `/admin`、`/teacher` 均 307 到 `/login`。
- 构建产物敏感词扫描：前端静态文件未发现 `SUPABASE_SERVICE_ROLE_KEY`、service_role 或示例密钥。
- 日志源码扫描：未发现输出密码、完整 Token 或内部邮箱的语句。

## 待真实数据库验证

在一次性 Supabase 开发环境中执行：

1. 对空数据库依次运行迁移 001、002、003，再重复运行一次同一组 SQL。
2. 执行 `supabase test db`，运行 `supabase/tests/phase0_rls.sql`。
3. 创建 admin、teacher A、teacher B 和两个班级，使用真实 Auth 与 Cookie 完成账号生命周期、刷新、退出和跨讲师 classId 越权测试。
4. 保存 HTTP 状态、数据库策略查询结果和审计日志脱敏结果作为最终数据库验收证据。

生产部署未执行。
