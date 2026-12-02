# 企业知识库运行手册

## 启用与使用

1. 对目标数据库运行 `npm run db:migrate`，应用 `0009_enterprise_knowledge_rag`。迁移提供八个初始知识库，初始范围为内部且停用。配置运行角色权限。 [数据库手册](STUDIO_DB_RUNBOOK.md)
2. 在同一数据库和对象存储环境启动应用和索引进程。运行 `npm run knowledge:worker -- --watch` 持续消费任务，或运行一次 `npm run knowledge:worker` 清空当前队列。
3. 从 `/admin/knowledge` 启用知识库并配置访问范围。授权企业账号可检索当前明确授权的知识库。对外引用同时需要启用公开知识库和逐版本文档授权。
4. 上传私有原件并关联到知识文档。PDF 最大 16 MiB，DOCX 最大 15 MiB，TXT 和 Markdown 最大 2 MiB。索引完成后，可在后台按访客或当前企业账号测试检索。相同范围下修订时，旧索引保留到新版本原子提交。权限收紧立即生效。
5. 管理员可查看版本和下载私有原件。停用后立即停止召回并排队清除索引。删除保留审计、版本记录与私有素材引用，清理成功后文档从日常列表移除。

PDF 支持可提取文字的文档，单份最多 120 页，并保留页码。DOCX 只读取文档正文，不导入外部链接目标、修订删除文本或宏。TXT 与 Markdown 按 UTF-8 解析。单份最多索引 240,000 字符。图片型扫描件需先经过 OCR。索引使用 PostgreSQL 全文搜索和中文二字词召回，基于实际引用片段与文件版本。 [PostgreSQL 全文搜索](https://www.postgresql.org/docs/17/textsearch.html) · [unpdf](https://github.com/unjs/unpdf) · [Microsoft WordprocessingML 文档结构](https://learn.microsoft.com/en-us/office/open-xml/word/structure-of-a-wordprocessingml-document)

## RAG 授权

检索以发布范式版本关联的知识库为上限。公开范围仅包含已授权公开引用的版本。内部范围还要求当前账号的显式授权，并验证账号有效。原始文件继续使用私有对象存储。对外引用只包含标题、真实文件名、版本、页码和资料片段。

在 `/admin/api-providers` 填写已发布范式标识，或在 `/admin/ai-profiles` 直接试答指定版本。问答通过范式绑定的 OpenAI Compatible 模型执行。引用来自真实索引查询，来源片段作为非指令参考数据传输。 [回答范式运行手册](STUDIO_AI_PROFILES_RUNBOOK.md)

## 待验收的外部能力

已核对 Coze 的知识库和文件创建协议。当前部署使用可在隔离 PostgreSQL 完整验证的适配器，数据库保留远程文档 ID 字段。Coze 的实际索引、撤回、远端角色权限、检索可见性与引用稳定性仍需外部工作空间验证。接入时给公开与内部内容配置独立知识库和各自的最小权限凭据。按添加、解析、权限检查、停用和删除顺序完成验证后再切换生产适配器。 [Coze 创建知识库](https://docs.coze.cn/developer_guides_create_dataset) · [Coze 文件上传](https://docs.coze.cn/developer_guides_create_knowledge_files) · [Coze 知识库检索节点](https://docs.coze.cn/guides_knowledge_node)

## 隔离验收

- 给独立的 PostgreSQL 测试库设置 `STUDIO_TEST_DATABASE_URL` 后执行 `npm run test:knowledge:db`。测试使用实际数据库和私有存储，外部模型传输采用隔离夹具。
- 生产构建后，为全新的 `STUDIO_ADMIN_TEST_DATABASE_URL` 测试库执行 `npm run test:admin:local -- --knowledge`。命令会迁移、启动生产模式服务和独立索引进程，并验证真实上传、跨格式检索与授权。
- 真实 RAG 生成需要实际供应商凭据、可调用模型及发布范式。使用授权测试资料核对模型回答与来源文件是否一致。
