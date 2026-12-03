# AIGC Studio 设计系统 v0.2

唯一视觉基准为用户提供的 Verdo 参考图。本地审阅路径为 `docs/design/reference.webp`，SHA-256 为 `418F17ECBD88A7AD57CBFBE6248769FA8E5BA9308C2822B95D0A168F521BD053`。公开交付以原创样片呈现纯白底色与暖色辅助表面、左右不对称构图、编辑式大字、自然斜光、小面积橙色与错位图文。

## 艺术方向

自然主义数字艺术与现代编辑式排版。主视觉以原创雕塑、真实材质感和自然阴影进入画面，保留标题与图像之间的留白。作品区可以由一张大图带两张较小的图，业务入口采用大图搭配线性图标清单。避免霓虹、粒子、持续发光、过量渐变、大面积毛玻璃和滚动劫持。

## 设计变量

[统一 CSS Tokens](../src/components/studio/tokens.css) 通过 `.studio-theme` 作用域为 Studio 页面和弹窗提供变量。

| Token | 值 | 用途 |
| --- | --- | --- |
| background | `#FFFFFF` | 主背景与深色按钮文字 |
| surface | `#EAE4D9` | 媒体底板、反馈状态与卡片 |
| stone | `#D8D4CB` | 骨架、间距和网格示例 |
| foreground | `#1A1A1A` | 标题、正文、实心按钮 |
| muted | `#77736C` | 次级装饰和色板 |
| accent | `#E87E22` | 品牌标记、选中点、分隔短线 |
| border | `#D5CEC3` | 非交互分隔线 |
| subtle-text | `#5B564E` | 页面辅助文字，在浅色表面保持可读 |
| outline / focus / danger | `#8D8478` / `#97450A` / `#9B342B` | 可操作边界、可见焦点和错误状态 |

英文 Manrope、中文思源黑体 Noto Sans SC 使用本地 Fontsource 可变字体（OFL-1.1），中文以 Unicode 子集按页面字符加载。系统无衬线字体兜底。桌面英文 Hero 使用 clamp 96–144px，窄屏调整为 56–96px 防止长字溢出。中文 Hero 56–88px，二级 36–56px，正文 16–18px，辅助通常 14px，窄屏色板数据标签 12px。标题行高约 0.92–1.12，正文 1.65。

内容宽度最大 1600px，桌面 12 列，页面左右留白 40–80px。平板 24–40px，手机 20–24px。8px 是间距刻度，主要区块垂直留白 64–128px。移动端按标题、说明、操作、视觉的阅读顺序单列流动。

## 组件

- Header、Footer、SectionHeading 提供站点结构与区块标记。
- PrimaryButton、OutlineButton、IconButton 支持链接或按钮用例。独立图标按钮有可访问名称，触控尺寸至少 44px。
- ProjectCard、FeatureCard、MediaFrame 支持作品媒体、图文入口与可选说明。MediaFrame 接受图片、视频或经业务验证的 iframe 作为子元素。
- CategoryTabs 是筛选按钮组，以 aria-pressed 表示选择。SearchBox 有明确名称及清除按钮。
- Dialog 使用 Radix 处理模态焦点、Escape、读屏名称和焦点返回。
- LoadingSkeleton、EmptyState、ErrorState、FormField 提供实际占位和语义。字段提示/错误由 aria-describedby 关联。
- Icon Registry 以稳定键映射 Lucide 图标，未知键回退为通用立方体。

## 动效与预览

页首以 600ms 淡入及 8px 位移进入，媒体 hover 放大 1.035 倍。媒体区使用 Motion 将滚动位移限制在 ±12px。系统减少动态时，去掉进入动画、骨架脉冲、图像缩放和视差。WebGL 技术验证沿用独立的 /verification/glb 页面。

`npm run dev` 后访问 `/design-system`。生产构建中该地址返回 404。运行 `npm run test:design` 可复核 1440px、768px 和 360px 截图、布局溢出、图片加载、减少动态、分类、搜索和弹窗键盘焦点。

预览使用 ImageGen 内置模式生成的石灰岩雕塑，图像保存在 `public/design-preview/`。该图及裁切均为组件示例。生成提示词见 [素材记录](design/preview-assets.md)。

## 企业管理后台

后台复用同一 `.studio-theme` 变量与字体。桌面用左侧分组导航、顶部工具栏和右侧内容区，手机将导航移入键盘可操作的菜单。后台表格保持横向滚动范围内，页面不产生横向溢出。浅米色为主背景，石灰色用于选中和辅助区域，橙色只用于选中线与状态点。写操作和确认弹窗沿用圆角、文字对比度、可见焦点与状态提示。

## 品牌官网

首页采用左字右图的 12 列 Hero、四联纵向能力色块、左图右文企业介绍和带圆形箭头的精选卡片。沿用上表色值、字族、导航、按钮、章节标题、作品卡片与弹窗。窄屏将 Hero 文案和图像改为上下流动。原创艺术样片和提示词见 [品牌视觉素材](design/brand-assets.md)。

主导航使用 React Bits GooeyNav。链接、顺序和图标由已发布的站点配置提供，黑色胶囊标记当前页。切换页面时胶囊短暂分合，平板及手机端的链接在品牌下方换行。减少动态效果、WebGL 2 不可用或禁用 JavaScript 时，当前页使用静态胶囊，链接仍可操作。

AI 问答入口在公开页面右下角显示为黑色胶囊。点击后展开轻量问答面板，支持键盘关闭和恢复焦点。窄屏保留边距，长对话只滚动记录区，输入区保持可操作。完整问答页可从面板打开。

企业介绍的团队成员使用 React Bits SpotlightCard，以墨黑底面和白色柔光聚焦头像、姓名与职位。联系方式指向统一商务合作页。公开授权、排序和头像仍由企业信息与素材库管理。
