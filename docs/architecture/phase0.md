# Phase 0 架构与权限说明

## 信任边界

浏览器仅提交用户名、密码、操作参数和不透明 Session Cookie。Route Handler 从 Session 解析当前用户，服务层忽略客户端提交的所有权字段，数据库 RLS 作为纵深防御。Service role 客户端只存在于 `src/server`。

## Session

`app_sessions.session_hash` 保存加 Pepper 的 SHA-256 哈希。Cookie 原值不落库；空闲有效期 8 小时，活动时续期，绝对上限 24 小时。账号停用或密码重置会撤销该用户的全部 Session。

## 班级人员

`classes.teacher_user_id` 保存主讲师兼容字段，`class_teacher_assignments` 是权限判断来源。部分唯一索引保证每班最多一个 `lead_teacher`，事务函数在重新分配时写入一个主讲师和零到多个助教。

## 数据库访问

浏览器不直接进行管理写操作。认证用户策略仍按 `auth.uid()` 限制资源；`app_sessions` 和 `audit_logs` 不授予浏览器策略。管理员事务函数仅向 `service_role` 授权，且再次校验传入的服务端 Session 用户确为有效管理员。

## 尚未启用

课件编辑器、自动保存、发布、学生 Token 验证、学生页面、PPT/PDF 导入和生产部署均属于后续阶段。
