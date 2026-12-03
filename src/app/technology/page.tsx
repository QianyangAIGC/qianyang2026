import Image from "next/image";
import { connection } from "next/server";
import { OutlineButton, SectionHeading, StudioIcon } from "@/components/studio/primitives";
import { BrandFrame } from "@/features/brand/public-shell";
import brand from "@/features/brand/brand.module.css";
import styles from "@/features/capabilities/capabilities.module.css";
import { ProjectBlocks } from "@/features/studio-content/block-renderers";
import { brandMetadata, readWebsite } from "@/server/studio/brand-public";
import { publicTechnologies } from "@/server/studio/capabilities";
import { readCompany } from "@/server/studio/company-content";

export const generateMetadata = () => brandMetadata("技术能力");

export default async function TechnologyPage() {
  await connection();
  const [site, technologies, company] = await Promise.all([readWebsite(), publicTechnologies(), readCompany(true)]);
  return <BrandFrame site={site} current="/technology" mainClass={brand.secondary}>
    <header className={brand.pageTitle}><span className={brand.eyebrow}>Technology</span><h1>技术能力</h1></header>
    {technologies.length ? <>
      <nav className={styles.navigator} aria-label="技术能力目录">{technologies.map((item) =>
        <OutlineButton key={item.slug} href={`#${item.slug}`}>{item.title}</OutlineButton>)}</nav>
      <div className={styles.entries}>{technologies.map((item) => <article className={styles.entry} id={item.slug} key={item.slug}>
        <h2>{item.title}</h2>
        {item.summary && <p className={styles.copy}>{item.summary}</p>}
        {item.coverAssetId && <Image className={styles.cover} alt="" width={1400} height={840} unoptimized src={`/api/v1/assets/${item.coverAssetId}`} />}
        <div className={styles.entryBody}>
          {item.description && <p className={styles.copy}>{item.description}</p>}
          <ProjectBlocks blocks={item.blocks} />
        </div>
      </article>)}</div>
    </> : <p className={brand.empty}>暂无公开的技术条目。</p>}
    {!!company?.workflow.length && <section className={brand.section}><SectionHeading title="制作流程" />
      <ol className={brand.steps}>{company.workflow.map((step, index) => <li key={index}><h3>{step.title}</h3><p>{step.detail}</p></li>)}</ol>
    </section>}
    <OutlineButton href="/lab">访问互动体验 <StudioIcon name="arrowRight" size={16} /></OutlineButton>
  </BrandFrame>;
}
