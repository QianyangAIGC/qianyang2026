# 企业 AI Gateway 运行手册

## 接入与验收

1. 运行 `npm run db:migrate` 应用 `0008_enterprise_ai_gateway`。为应用运行角色授予所需表权限。 [数据库运行手册](STUDIO_DB_RUNBOOK.md)
2. 在部署环境填入实际服务密钥并重启应用。OpenAI 使用 `STUDIO_AI_KEY_OPENAI`，中国版扣子使用 `STUDIO_AI_KEY_COZE`。第三方服务需要额外设置 `STUDIO_AI_KEY_HOSTS`，值形如 `STUDIO_AI_KEY_PARTNER=api.partner.example`。对应变量 `STUDIO_AI_KEY_PARTNER` 保存令牌，多个绑定用逗号分隔。
3. 企业管理员打开 `/admin/api-providers`，选择协议，填写服务标识、准确的 HTTPS 域名、路径、模型或扣子 ID、每日调用次数及并发上限。API Key 字段填写变量名。保存需要当前表单连接测试通过。连接测试会向供应商发送一次真实短问答。
4. 启用供应商并设为默认。在问答验证区询问通用业务问题，确认服务器返回实际文本和结束事件。验证默认路由切换时配置第二项并重复。
5. 部署需验证出口网络允许已绑定供应商访问，以及反向代理是否保持 SSE 和客户端连接取消。应用要求 Node.js 运行时。

| 协议 | 输入与输出 |
| --- | --- |
| OpenAI Compatible | OpenAI 官方主机使用 `/v1/chat/completions` 与 `max_completion_tokens`。其他绑定域名使用配置路径与兼容 `max_tokens` 协议。 |
| Coze Bot | `https://api.coze.cn/v3/chat`。发送文本上下文。从答复 SSE 事件提取文本，可由网关聚合成 JSON。Bot ID 需允许该密钥调用。 |
| Coze Workflow | `/v1/workflow/run` 或 `/v1/workflow/stream_run`。工作流参数名可配置，普通 JSON 从输出路径读取，SSE 读取 Message 事件。 |
| Custom HTTP | 固定 HTTPS POST 和 Bearer，JSON 正文只含一个配置命名的文本字段。返回项为 JSON 中指定路径的文本，或一组包含该路径的 SSE 事件，以 `done` 或 `[DONE]` 结束。 |

公开模型信息与接口字段需按各供应商合同填写。Coze Bot、Workflow 与 Custom HTTP 的上游最大生成量和模型费用还需由对应服务配置，网关统一限制回复字符数、请求时长、UTC 调用次数和并发。用量只累计上游报告的 Token，无报告时保留空值。 [OpenAI Chat Completions](https://developers.openai.com/api/reference/resources/chat) · [Coze Bot](https://docs.coze.cn/developer_guides_chat_v3) · [Coze Workflow](https://docs.coze.cn/developer_guides_workflow_run) · [Coze Workflow SSE](https://docs.coze.cn/developer_guides_workflow_stream_run)

## 权限与保留

网关用于企业后台接入验收，要求 `ai:configure`。每次续写只从当前账号的会话读取最近 10 条记录。范式问答只恢复同一发布版本的历史问题，24 小时后会话失效。运行角色只追加审计。归档策略可定期按已过期的后台会话清理消息，原请求计数与脱敏统计保留。生产使用独立维护账号执行。 [回答范式运行手册](STUDIO_AI_PROFILES_RUNBOOK.md)

## 测试

- `npm run test:ai:db` 对空的 `STUDIO_TEST_DATABASE_URL` 测试库验证四种传输契约、版本、会话、取消、超时和数据库预算。上游响应采用隔离夹具。
- `npm run test:admin:local -- --ai-gateway` 使用未配置的生产模式服务器验证页面、API 权限和明确失败反馈。
- 启用真实付费验收时，在独立测试进程注入 `STUDIO_AI_KEY_OPENAI` 和 `STUDIO_E2E_REAL_AI_MODEL`，使用新建 `STUDIO_ADMIN_TEST_DATABASE_URL`，执行 `npm run test:admin:local -- --ai-real`。该流程会通过后台提交连接测试并验证真实 SSE。
