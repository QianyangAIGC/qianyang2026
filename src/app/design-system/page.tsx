import Image from "next/image";
import { notFound } from "next/navigation";
import { FeatureCard, Footer, Header, MediaFrame, OutlineButton, PrimaryButton, SectionHeading, StudioIcon, classes } from "@/components/studio/primitives";
import { GentleParallax } from "@/components/studio/motion";
import { ControlsShowcase, ProjectShowcase } from "@/features/design-system/showcase";
import type { StudioIconName } from "@/lib/studio-icons";
import styles from "@/components/studio/studio.module.css";

export const metadata = { title: "设计系统 · AIGC Studio", robots: { index: false, follow: false } };

const navigation = [
  { href: "#foundations", label: "视觉基础", current: true },
  { href: "#projects", label: "作品组件" },
  { href: "#controls", label: "交互组件" },
] as const;
const palette = [
  ["background", "#F4EEE5"], ["surface", "#EAE4D9"], ["stone", "#D8D4CB"],
  ["foreground", "#1A1A1A"], ["muted", "#77736C"], ["accent", "#E87E22"], ["border", "#D5CEC3"],
] as const;
const icons: ReadonlyArray<[StudioIconName, string]> = [["film", "影片"], ["box", "模型"], ["layers", "图层"], ["search", "搜索"], ["arrowUpRight", "导航"], ["error", "异常"]];
const image = "/design-preview/limestone-study.webp";

export default function DesignSystemPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <div className={classes("studio-theme", styles.page)} id="top">
    <div className={styles.container}>
      <Header links={navigation} home="#top" action={<OutlineButton href="/">工程首页 <StudioIcon name="arrowUpRight" size={16} /></OutlineButton>} />
      <main>
        <div className={classes(styles.hero, styles.grid, styles.entry)}>
          <div className={styles.heroText}>
            <p className={styles.eyebrow}>AIGC Studio · 设计系统</p>
            <h1 className={styles.display} lang="en">Form<br />&amp; light.</h1>
            <p>自然材质、紧凑的大字与克制的色彩，构成工作室网站的视觉基础。</p>
            <div className={styles.row}><PrimaryButton href="#foundations">浏览设计规范 <StudioIcon name="arrowDown" size={17} /></PrimaryButton><OutlineButton href="#controls">试用组件</OutlineButton></div>
          </div>
          <div className={styles.heroMedia}>
            <MediaFrame ratio="landscape"><Image fill loading="eager" fetchPriority="high" sizes="(max-width: 767px) 100vw, 58vw" src={image} alt="暖色展厅中一座弯折的石灰岩雕塑" /></MediaFrame>
          </div>
        </div>

        <section id="foundations" className={styles.section}>
          <SectionHeading eyebrow="Foundations" title="色彩与排版" description="米白是页面底色。琥珀橙用于小面积强调，墨黑承担主要文字与操作。" />
          <div className={styles.palette}>{palette.map(([token, hex]) => <figure key={token} className={styles.swatch}>
            <div style={{ background: `var(--${token})` }} /><figcaption><strong>{token}</strong><code>{hex}</code></figcaption>
          </figure>)}</div>
          <div className={classes(styles.section, styles.grid)}>
            <div className={styles.typeSample}>
              <p className={styles.eyebrow}>Manrope / 思源黑体</p>
              <p className={styles.displayZh}>形与光。</p>
              <p className={styles.headingSample}>让作品占据画面</p>
              <p>大标题以紧凑行高建立层次，正文以 16–18px 和舒适的行距承载阅读。</p>
              <p className={styles.caption}>辅助文字 · 14px</p>
            </div>
            <div className={styles.scaleSample}>
              <h3 className={styles.smallHeading}>8px 间距</h3>
              <div className={styles.spaceRow}>{[8, 16, 24, 32, 48, 64].map((space) => <span key={space}><i style={{ width: space }} />{space}</span>)}</div>
              <h3 className={styles.smallHeading}>12 列桌面栅格</h3>
              <div className={styles.ruler} aria-hidden>{Array.from({ length: 12 }, (_, index) => <i key={index} />)}</div>
              <div className={styles.icons}>{icons.map(([icon, label]) => <span key={icon}><StudioIcon name={icon} />{label}</span>)}</div>
            </div>
          </div>
        </section>

        <section id="projects" className={styles.section}>
          <SectionHeading eyebrow="Projects" title="作品卡片" description="同一张原创测试素材的展示变体。分类与搜索可在预览中试用。" />
          <ProjectShowcase />
        </section>

        <section id="media" className={styles.section}>
          <SectionHeading eyebrow="Media and features" title="媒体与业务入口" />
          <div className={styles.grid}>
            <div className={styles.featureMedia}><GentleParallax>
              <MediaFrame ratio="wide"><Image fill sizes="(max-width: 767px) 100vw, 58vw" src={image} alt="石雕在自然斜光下的媒介预览" /></MediaFrame>
            </GentleParallax></div>
            <div className={styles.featureList}>
              <FeatureCard icon="film" title="影视作品" description="横幅影像与封面比例。" href="#projects" />
              <FeatureCard icon="box" title="3D 实验" description="访问现有 GLB 加载测试。" href="/verification/glb" />
              <FeatureCard icon="layers" title="视觉规范" description="查看字体、色彩与栅格。" href="#foundations" />
            </div>
          </div>
        </section>

        <section id="controls" className={styles.section}>
          <SectionHeading eyebrow="Interface" title="控件与反馈" />
          <ControlsShowcase />
        </section>
      </main>
      <Footer links={navigation} home="#top" label="设计系统 · 开发预览" />
    </div>
  </div>;
}
