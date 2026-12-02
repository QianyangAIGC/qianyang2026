import Image from "next/image";
import Link from "next/link";
import { OutlineButton, PrimaryButton, ProjectCard, SectionHeading, StudioIcon } from "@/components/studio/primitives";
import { BrandFrame } from "@/features/brand/public-shell";
import { Showreel } from "@/features/brand/showreel";
import { GlbVerification } from "@/features/verification/glb";
import { readPublicTechnologies, readWebsite } from "@/server/studio/brand-public";
import { readCompany } from "@/server/studio/company-content";
import { readPublicProjects } from "@/server/studio/public-projects";
import styles from "@/features/brand/brand.module.css";
import { isStudioIconName } from "@/lib/studio-icon-keys";
import type { SiteInput } from "./contracts";
import { createSiteConfigService } from "@/server/studio/site-config";
import { getStudioDatabase } from "@/db/studio/client";
import { HeroSlides } from "./hero-slides";

const focus = [
  { name: "AI Film", label: "AIGC 影视制作", icon: "film", href: "/services" },
  { name: "Commercial", label: "商业广告", icon: "image", href: "/services" },
  { name: "3D Art", label: "数字艺术与虚拟制作", icon: "box", href: "/showroom" },
  { name: "AI Lab", label: "AI 技术应用", icon: "scan", href: "/lab" },
] as const;

export async function BrandHome({ preview }: { preview?: SiteInput }) {
  const website = await (preview ? createSiteConfigService(getStudioDatabase()).getPublicConfig(preview) : readWebsite()).catch(() => null);
  const selected = website?.presentation.featuredIds ?? null;
  const [companyResult, projectResult, technologyResult] = await Promise.allSettled([
    readCompany(true), readPublicProjects({ featured: selected === null, projectIds: selected ?? undefined, page: 1 }), readPublicTechnologies(4),
  ]);
  const site = website;
  const company = companyResult.status === "fulfilled" ? companyResult.value : null;
  const featured = projectResult.status === "fulfilled" ? projectResult.value.rows.slice(0, 3) : [];
  const technologies = technologyResult.status === "fulfilled" ? technologyResult.value : [];
  const hero = site?.hero;
  const heroFile = hero ? `/api/v1/assets/${hero.id}` : "/studio/travertine-motion.webp";
  const aboutImage = company?.featureAssetId ? `/api/v1/assets/${company.featureAssetId}` : "/studio/virtual-set-study.webp";
  const title = site?.heroTitle.trim() || "Create\nBeyond\nImagination.";
  const custom = site?.presentation;
  const entries = custom?.focus.length ? custom.focus.map((item) => {
    const icon = item.iconId ? custom.focusIcons[item.iconId] : undefined;
    return { name: item.title, label: item.detail, href: item.href, icon: icon && isStudioIconName(icon) ? icon : "box" as const };
  }) : focus;

  return <BrandFrame site={site} current="/">
    <section className={styles.hero} aria-labelledby="home-hero">
      <div className={styles.heroText}>
        <span className={styles.eyebrow}>AIGC 影视与数字艺术</span>
        <h1 id="home-hero" lang="en">{title.split("\n").map((line, index) => <span key={index}>{line}</span>)}</h1>
        <p>{custom?.heroSubtitle || site?.defaultDescription || "面向品牌与商业项目的 AIGC 影视、数字艺术与虚拟制作工作室。"}</p>
        {site?.showreelAssetId || site?.showreelUrl
          ? <Showreel assetId={site.showreelAssetId} source={site.showreelUrl} />
          : <OutlineButton href="/projects" className={styles.reelFallback}>浏览商业作品 <StudioIcon name="arrowRight" size={16} /></OutlineButton>}
      </div>
      <div className={styles.heroVisual} data-default={!hero}>
        <HeroSlides images={custom?.heroSlides ?? []}>{hero?.kind === "video" ? <video src={heroFile} controls playsInline preload="none" aria-label="首页视觉视频" />
          : hero?.kind === "model" ? <GlbVerification src={heroFile} label="主视觉模型" interactive />
            : <Image src={heroFile} alt={hero ? "工作室首页主视觉" : "带有琥珀矿物纹理的悬浮石雕"} width={1400} height={1050}
              unoptimized={!!hero} preload sizes="(max-width: 620px) 90vw, 55vw" />}</HeroSlides>
      </div>
    </section>
    <section className={`${styles.section} ${styles.capabilities}`} aria-label="企业核心能力">
      <div className={styles.capIntro}><SectionHeading title="企业核心能力" eyebrow="What we do" />
        <OutlineButton href="/services">企业服务 <StudioIcon name="arrowRight" size={16} /></OutlineButton>
      </div>
      <div className={styles.capSwatches}>{entries.map((item, index) => <Link key={index} href={item.href} className={styles.capSwatch}>
        <StudioIcon name={item.icon} />
        <div><strong lang="en">{item.name}</strong><small>{item.label}</small></div>
      </Link>)}</div>
      <div className={styles.capPhoto}><Image alt="自然斜光下的岩层材质样片" src="/design-preview/limestone-detail.webp"
        fill sizes="(min-width: 1151px) 27vw, 1px" /></div>
    </section>
    <section className={`${styles.section} ${styles.split}`} aria-label="企业介绍">
      <div className={styles.splitArt}><Image src={aboutImage} alt={company?.featureAssetId ? "企业介绍主图" : "青铜装置与暖色摄影棚的原创视觉样片"}
        width={1440} height={810} sizes="(max-width: 620px) 92vw, 52vw" unoptimized={!!company?.featureAssetId} /></div>
      <div className={styles.splitCopy}>
        <SectionHeading title={company?.name || "影像创意，数字制作"} eyebrow="About the studio" />
        <p>{custom?.homeIntro || company?.summary || "为品牌视觉叙事提供从创意构思到数字制作的服务。"}</p>
        <ul className={styles.valueList}>{(company?.capabilities.length ? company.capabilities.slice(0, 3).map((entry) => entry.title)
          : ["影视叙事与创意", "数字场景与虚拟制作", "面向商业交付的制作流程"]).map((item, index) =>
          <li key={`${item}-${index}`}><StudioIcon name={index === 0 ? "film" : index === 1 ? "box" : "layers"} size={18} />{item}</li>)}</ul>
        <PrimaryButton href="/about">关于我们 <StudioIcon name="arrowRight" size={16} /></PrimaryButton>
      </div>
    </section>
    <section className={styles.section} aria-label="精选商业作品">
      <div className={styles.sectionBar}><SectionHeading title="精选商业作品" eyebrow="Selected work" />
        <OutlineButton href="/projects">查看作品 <StudioIcon name="arrowRight" size={16} /></OutlineButton>
      </div>
      {featured.length ? <div className={styles.workGrid}>{featured.map((work) => <ProjectCard key={work.slug}
        title={work.title} category={work.categories.join(" · ")} href={`/projects/${work.slug}`}
        media={work.coverAssetId ? <Image src={`/api/v1/assets/${work.coverAssetId}`} alt="" width={1000} height={625} unoptimized /> : null} />)}</div>
        : <p className={styles.empty}>{projectResult.status === "fulfilled" ? "暂无公开的精选作品。" : "作品暂时无法读取。"}</p>}
    </section>
    <section className={`${styles.section} ${styles.technology}`} aria-label="技术能力与制作流程">
      <div className={styles.sectionBar}><SectionHeading title="技术能力与制作流程" eyebrow="Technology & production" />
        <OutlineButton href="/technology">了解技术能力 <StudioIcon name="arrowRight" size={16} /></OutlineButton>
      </div>
      {technologies.length || company?.workflow.length ? <ol className={styles.steps}>
        {(company?.workflow.length ? company.workflow : technologies.map((entry) => ({ title: entry.title, detail: entry.summary }))).map((entry, index) =>
          <li key={index}><h3>{entry.title}</h3><p>{entry.detail}</p></li>)}
      </ol> : <p className={styles.empty}>暂无公开的技术流程资料。</p>}
    </section>
    {custom?.blocks.map((block, index) => <section className={styles.section} key={index}>
      <SectionHeading title={block.title} /><p className={styles.editorialText}>{block.detail}</p>
      {block.href && <OutlineButton href={block.href}>了解更多 <StudioIcon name="arrowRight" size={16} /></OutlineButton>}
    </section>)}
    <section className={`${styles.section} ${styles.collaborate}`} aria-labelledby="collaborate">
      <div><h2 id="collaborate">{custom?.businessTitle || "Let's Work Together"}</h2><p>{custom?.businessText || "从创意简报到项目交付，欢迎与我们讨论合作。"}</p></div>
      <PrimaryButton href="/contact">商务合作 <StudioIcon name="arrowUpRight" size={16} /></PrimaryButton>
    </section>
  </BrandFrame>;
}
