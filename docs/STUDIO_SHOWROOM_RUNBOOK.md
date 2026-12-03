# 企业能力与数字展厅

部署前依次执行迁移 `0006_service_technology_experience` 和 `0007_enterprise_3d_showroom`。第 09 阶段初始业务名称为草稿。运营人员可在 `/admin/services`、`/admin/technology` 和 `/admin/lab` 补充企业资料、案例和媒体，并按公开授权发布。体验页标识静态工作流和实时 AI。镜头构思体验使用 `STUDIO_LAB_OPENAI_API_KEY`、`STUDIO_LAB_OPENAI_MODEL`、`STUDIO_LAB_ORIGIN` 和 UTC 每日次数 `STUDIO_LAB_DAILY_LIMIT`。

## 发布三维展品

1. 在素材库上传模型和静态封面。使用独立 GLB 或自包含 glTF。外部纹理和缓冲区应在导出时打包进 GLB。
2. 可上传演示视频。Blender、FBX、OBJ 和 UE 工程作为独立授权素材。Blender 与 UE 源工程打成 ZIP，FBX、OBJ 也可单独上传。工程素材默认保持私有。
3. 进入 `/admin/models` 创建展品，关联素材和商业作品。填写简介、软件、面数、材质、参数及默认查看器设置。相机距离以包围球和视口比例为基准，热点使用归一化后居中的模型坐标。
4. 确认展品、模型和海报的公开授权后发布。每个展品单独启用原始工程下载，下载者需要企业会话和 `assets:manage`。修改已发布展品时，先隐藏，再编辑和发布。

## 运行时

列表只读取静态缩略图。详情的渲染模块、模型、转码器和 HDRI 均由访客主动开启后加载。移动端 DPR 最大 1.25，关闭抗锯齿，缓存工作进程各限一个。移动端超过 45 MiB 时显示封面及已配置的视频。WebGL 2 不可用、上下文丢失或模型解码失败时回退海报。减少动态偏好会取消初始自动播放和旋转。

查看器支持 Draco、KTX2 和 Meshopt。Meshopt 解码器由 Three.js 包提供，与查看器一同按需加载。桌面端的产品模型使用接触阴影，线框、动画播放和部件显隐时停用阴影，以保持工程观察清晰。

`npm run dev` 和 `npm run build` 从所锁定的 Three.js 复制 Draco 与 Basis 转码器。独立镜像或自定义部署产物需要保留构建生成的 `public/showroom/decoders` 和 `public/studio/studio-small-03-1k.hdr`。环境贴图为 Greg Zaal 的 Studio Small 03，1K Radiance HDR，CC0。 [Poly Haven 原始发布](https://polyhaven.com/a/studio_small_03)

UE Pixel Streaming 作为独立扩展。验收素材出处见 [测试夹具说明](../tests/fixtures/showroom/README.md)。

本地真实数据库和浏览器验收使用新建的隔离 `studio_test_*` 库。生产构建完成后设置 `STUDIO_ADMIN_TEST_DATABASE_URL` 并执行 `npm run test:admin:local -- --capabilities` 或 `npm run test:admin:local -- --showroom`。两组测试各使用独立测试库。
