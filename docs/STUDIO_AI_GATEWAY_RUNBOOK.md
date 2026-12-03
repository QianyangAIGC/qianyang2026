# 企业 AI Gateway 运行手册

## 接入与验收

要在后台填写并保存 API Key，先执行 `0012` 数据库迁移，在服务端设置 `STUDIO_AI_CREDENTIAL_KEY`。可通过 `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"` 在受控环境生成密钥。各运行实例及备份恢复使用同一环境对应的值，并将该值与数据库备份分开保管。更换或丢失加密主密钥后，需重新输入、测试并保存供应商 API Key。

在「API 配置」选择供应商预设，填写 API Key 后直接点击「执行连接测试」。测试成功会显示实际回复，可按需保存配置。接口地址和额度在「高级设置」中。测试临时输入的密钥时无需配置加密主密钥。已有供应商通过「编辑及测试」更换密钥。留空时沿用已保存的密钥或服务端环境变量。自定义域名仍需部署端绑定。

1. 运行 `npm run db:migrate` 应用当前迁移。为应用运行角色授予所需表权限。 [数据库运行手册](STUDIO_DB_RUNBOOK.md)
2. 使用环境变量方式时，在部署环境填入实际服务密钥并重启应用。OpenAI 使用 `STUDIO_AI_KEY_OPENAI`，中国版扣子使用 `STUDIO_AI_KEY_COZE`。自定义域名使用 `STUDIO_AI_KEY_HOSTS`，格式为 `STUDIO_AI_KEY_PARTNER=api.partner.example`，多个绑定用逗号分隔。
3. 在 `/admin/api-providers` 填写协议、HTTPS 域名、接口路径、模型或扣子 ID、每日调用次数及并发上限。连接测试会向供应商发送一次短问答。
4. 启用供应商，并在供应商列表点击「设为默认」。出现「当前默认」后，后台问答和悬浮助手的管理员试答可调用该模型。连接测试成功只确认供应商能响应。验证默认路由切换时配置第二项并重复。
5. 部署需验证出口网络允许已绑定供应商访问，以及反向代理是否保持 SSE 和客户端连接取消。应用要求 Node.js 运行时。

| 协议 | 输入与输出 |
| --- | --- |
| OpenAI Compatible | OpenAI 官方主机使用 `/v1/chat/completions` 与 `max_completion_tokens`。其他绑定域名使用配置路径与兼容 `max_tokens` 协议。 |
| Coze Bot | `https://api.coze.cn/v3/chat`。发送文本上下文。从答复 SSE 事件提取文本，可由网关聚合成 JSON。Bot ID 需允许该密钥调用。 |
| Coze Workflow | `/v1/workflow/run` 或 `/v1/workflow/stream_run`。工作流参数名可配置，普通 JSON 从输出路径读取，SSE 读取 Message 事件。 |
| Custom HTTP | 固定 HTTPS POST 和 Bearer，JSON 正文只含一个配置命名的文本字段。返回项为 JSON 中指定路径的文本，或一组包含该路径的 SSE 事件，以 `done` 或 `[DONE]` 结束。 |

公开模型信息与接口字段需按各供应商合同填写。Coze Bot、Workflow 与 Custom HTTP 的上游最大生成量和模型费用还需由对应服务配置，网关统一限制回复字符数、请求时长、UTC 调用次数和并发。用量只累计上游报告的 Token，无报告时保留空值。 [OpenAI Chat Completions](https://developers.openai.com/api/reference/resources/chat) · [Coze Bot](https://docs.coze.cn/developer_guides_chat_v3) · [Coze Workflow](https://docs.coze.cn/developer_guides_workflow_run) · [Coze Workflow SSE](https://docs.coze.cn/developer_guides_workflow_stream_run)

## 模型下拉选择

「API 配置」提供供应商和模型两个下拉框，也可选择「自定义 Model ID」。Google Gemini 使用 `STUDIO_AI_KEY_GEMINI`，千问北京地域使用 `STUDIO_AI_KEY_QWEN`，Mistral AI 使用 `STUDIO_AI_KEY_MISTRAL`。将对应密钥注入服务端，重启应用后执行连接测试。模型可用性取决于供应商账户和地域。 [Google Gemini](https://ai.google.dev/gemini-api/docs/openai) · [阿里云百炼](https://help.aliyun.com/zh/model-studio/compatibility-of-openai-with-dashscope) · [Mistral](https://docs.mistral.ai/getting-started/quickstarts/studio/activate-and-generate-api-key)

## DeepSeek
在「API 配置」选择「供应商预设 → DeepSeek」。可在页面填写 API Key，也可在部署环境设置 `STUDIO_AI_KEY_DEEPSEEK`。表单预填官方主机、`/chat/completions` 和 `deepseek-flash`。需要 Pro 时可将 Model ID 改为 `deepseek-v4-pro`。网关采用非思考对话模式，流式请求包含用量统计。 [官方接口文档](https://api-docs.deepseek.com/)

## 权限与保留

连接测试会区分 Base URL 格式、密钥域名绑定、DNS 解析和供应商认证错误。系统 DNS 将内置供应商域名全部解析到 `198.18.0.0/15` 时，网关会通过 Cloudflare DNS over HTTPS 重新查询。查询只包含供应商域名。网关验证解析结果及供应商证书，并固定公网 IP。自定义域名使用部署环境的正常公网解析。

网关用于企业后台接入验收，要求 `ai:configure`。每次续写只从当前账号的会话读取最近 10 条记录。范式问答只恢复同一发布版本的历史问题，24 小时后会话失效。运行角色只追加审计。归档策略可定期按已过期的后台会话清理消息，原请求计数与脱敏统计保留。生产使用独立维护账号执行。 [回答范式运行手册](STUDIO_AI_PROFILES_RUNBOOK.md)

## 测试

- `npm run test:ai:db` 对空的 `STUDIO_TEST_DATABASE_URL` 测试库验证四种传输契约、版本、会话、取消、超时和数据库预算。上游响应采用隔离夹具。
- `npm run test:admin:local -- --ai-gateway` 使用未配置的生产模式服务器验证页面、API 权限和明确失败反馈。
- 启用真实付费验收时，在独立测试进程注入 `STUDIO_AI_KEY_OPENAI` 和 `STUDIO_E2E_REAL_AI_MODEL`，使用新建 `STUDIO_ADMIN_TEST_DATABASE_URL`，执行 `npm run test:admin:local -- --ai-real`。该流程会通过后台提交连接测试并验证真实 SSE。
