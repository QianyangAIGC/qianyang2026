import Image from "next/image";
import { connection } from "next/server";
import { PrimaryButton, SectionHeading, StudioIcon } from "@/components/studio/primitives";
import { BrandFrame } from "@/features/brand/public-shell";
import styles from "@/features/brand/brand.module.css";
import { readWebsite } from "@/server/studio/brand-public";
import { readCompany } from "@/server/studio/company-content";

export const metadata = { title: "企业介绍 · AIGC Studio" };

export default async function AboutPage() {
  await connection();
  const [site, company] = await Promise.all([readWebsite(), readCompany(true)]);
  const image = company?.featureAssetId ? `/api/v1/assets/${company.featureAssetId}` : "/studio/virtual-set-study.webp";
  return <BrandFrame site={site} current="/about" mainClass={styles.secondary}>
    <header className={styles.pageTitle}><span className={styles.eyebrow}>About the studio</span>
      <h1>{company?.name || "企业介绍"}</h1>
      {company?.summary && <p>{company.summary}</p>}
    </header>
    <section className={styles.split}>
      <div className={styles.splitArt}><Image src={image} width={1440} height={810}
        alt={company?.featureAssetId ? "企业主图" : "虚拟摄影棚视觉样片"} sizes="(max-width: 620px) 90vw, 58vw" unoptimized={!!company?.featureAssetId} /></div>
      <div className={styles.splitCopy}>
        <SectionHeading title="工作室简介" />
        <p>{company?.description || company?.summary || "AIGC Studio 聚焦企业影视、数字艺术与虚拟制作。公开企业资料将在确认后更新。"}</p>
        <PrimaryButton href="/contact">商务合作 <StudioIcon name="arrowUpRight" size={16} /></PrimaryButton>
      </div>
    </section>
    {!!company?.capabilities.length && <section className={styles.section}><SectionHeading title="业务能力" />
      <div className={styles.directory}>{company.capabilities.map((item, index) =>
        <article key={index}><h3>{item.title}</h3><p>{item.detail}</p></article>)}</div>
    </section>}
    {!!company?.team.length && <section className={styles.section}><SectionHeading title="团队" />
      <div className={styles.directory}>{company.team.map((person) => <article key={person.id}>
        {person.portraitAssetId && <Image alt="" width={600} height={600} unoptimized src={`/api/v1/assets/${person.portraitAssetId}`} />}
        <h3>{person.name}</h3><p>{person.jobTitle}</p>{person.biography && <p>{person.biography}</p>}
      </article>)}</div>
    </section>}
    {!!company?.honors.length && <section className={styles.section}><SectionHeading title="资质与荣誉" />
      <div className={styles.directory}>{company.honors.map((honor) => <article key={honor.id}>
        <h3>{honor.title}</h3><p>{honor.issuer}</p>
        {honor.awardedAt && <time dateTime={honor.awardedAt}>{honor.awardedAt}</time>}
        {honor.certificateAssetId && <p><a href={`/api/v1/assets/${honor.certificateAssetId}`}>查看公开资质文件 ↗</a></p>}
      </article>)}</div>
    </section>}
    {!!company?.milestones.length && <section className={styles.section}><SectionHeading title="发展历程" />
      <ol className={styles.steps}>{company.milestones.map((item, index) => <li key={index}><h3>{item.title}</h3><p>{item.detail}</p></li>)}</ol>
    </section>}
  </BrandFrame>;
}
