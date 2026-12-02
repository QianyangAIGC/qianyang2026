# 素材资源库 v0.3.1

在应用数据库执行 `npm run db:migrate` 后，从 `/admin/assets` 打开资源库。管理员需要 `assets:manage`。当前作品表单已接入 MediaSelector。服务、展厅、知识库和设置可在实现各自表单时按种类或公开范围查询已就绪素材，用稳定的素材 ID 保存关联。

## 文件与上传

支持 JPG、PNG、WebP、AVIF、MP4、WebM、MP3、WAV、PDF、DOCX、UTF-8 TXT/Markdown、GLB、glTF，以及经授权的 ZIP、未压缩 BLEND 和 UE 的 UASSET/UMAP。需要外部文件的 glTF 应先打包为自包含 GLB 或允许的 data URI 资源。工程文件作为附件交付，应用不解包或执行。

支持每批最多 25 个文件，分片 8 MiB，单文件最高 190 MiB。图片 30 MiB、音频 120 MiB、PDF 40 MiB、DOCX 15 MiB、glTF 16 MiB、文本 2 MiB。格式上限同时由 UI 和服务器检查。S3 非末尾分片至少 5 MiB。8 MiB 请求小于 [Coze 部署网页的上传限制](https://docs.coze.cn/guides_vibe_coding_limit)，总大小低于 [内置对象存储文件上限](https://docs.coze.cn/guides_integrate_storage)。

每次上传创建 pending 索引，记录随机对象键、所属账号和 24 小时分片任务。服务端检查分片长度、对象字节数、文件头与适用结构，校验成功才标记 ready。文本必须是 UTF-8，DOCX 检查 ZIP 目录和 Office 文档结构，GLB/glTF 拒绝外部 URI。应用不提供杀毒或工程文件的安全保证。浏览器队列支持失败重试，复用服务器已确认分片，页面关闭后未完任务由维护命令回收。

## 存储环境

本地/test 使用 `.local/assets`，可通过 `STUDIO_ASSET_LOCAL_DIR` 指向另一个 `.local/` 内目录。Git 与 Next.js 服务端部署追踪均排除该目录。生产拒绝本地文件适配器。

在 Coze 运行时设置 `STUDIO_PLATFORM=coze`，默认使用 Coze Storage 的 S3 兼容端点及桶名 `COZE_BUCKET_ENDPOINT_URL`、`COZE_BUCKET_NAME`。将已取得的 **Storage workload access token** 通过可信部署侧注入，提供 `STUDIO_COZE_STORAGE_TOKEN_FILE` 的轮换文件或短时环境变量 `STUDIO_COZE_STORAGE_TOKEN`。应用按 [Coze 存储 SDK 文档](https://docs.coze.cn/guides_integrate_storage_sdk)发送 `x-storage-token`。此应用不自行冒充 Coze workload identity 签发令牌。授权与原生端点的 multipart、Range GET 和清理接口需在目标环境验收。

若部署方使用独立 S3 兼容的私有桶，设 `STUDIO_ASSET_STORAGE_PROVIDER=s3`，按模板填写 endpoint、region、bucket、key、secret 及 path-style 选项。禁止给桶或原始对象开放匿名读。浏览器只使用本站受控下载接口，应用不把供应商签名或对象地址持久化为公开链接。换桶应先迁对象并核对索引，旧环境有未处理删除任务时保留可用适配配置。

## 权限、删除与运维

上传一律默认私有，发布作品时仍按业务规则核验素材公开状态。管理员在确认公开授权后可明确切换适用素材。工程附件保持私有，原文件下载使用 Content-Disposition，未经授权的匿名请求不可读取。预览支持图片、音视频、纯文本及 GLB/glTF，PDF 取决于浏览器沙盒预览支持，DOCX 和工程附件提供下载。

删除先在同一 PostgreSQL 事务创建清理任务并移除索引。真实 FK 会拦截仍被作品、服务、模型、知识库或设置引用的对象，旧软删除内容保留的引用同样受保护。随后删除对象；失败时报告待清理。定期在受控运维环境运行 `npm run assets:maintenance` 重试清理、取消陈旧分片并移除过期收据。S3 生产桶可另配置自动取消超期未完成 multipart，覆盖网络中断后无可追踪上传 ID 的情况。

## 嵌入配置

管理员可保存单个 iframe、受准入的独立 MP4/WebM URL 或外部链接。服务器只保存规范化 HTTPS 地址及类型。白名单支持哔哩哔哩、YouTube、Sketchfab、Vimeo。移除原始属性、自动播放参数和未允许参数，拦截脚本、事件、srcdoc、非法主机和协议。独立视频链接需有可识别的容器扩展名。其他 HTTPS 服务只提供外部链接。iframe 使用固定 sandbox 和 allow；若来源限制嵌入，外部打开入口始终可用。嵌入配置保存在库中供预览，作品区块编辑接入留待相应 CMS 阶段。

## 验收

对已配置的隔离应用执行 `npm run test:assets`，配置方式同后台浏览器验收。在本机从空的一次性 PostgreSQL 开始可使用 `npm run test:admin:local -- --assets`。验收用真实媒体文件、分片重试和持久化索引，第三方播放器通过浏览器拦截测试，只验证本地生成的 iframe 属性，不代表供应商允许某具体作品嵌入。
