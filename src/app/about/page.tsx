import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";
import type { CSSProperties } from "react";
import { PrimaryButton, SectionHeading, StudioIcon } from "@/components/studio/primitives";
import SpotlightCard from "@/components/studio/SpotlightCard";
import { BrandFrame } from "@/features/brand/public-shell";
import styles from "@/features/brand/brand.module.css";
import { brandMetadata, readWebsite } from "@/server/studio/brand-public";
import { readCompany } from "@/server/studio/company-content";

export const generateMetadata = () => brandMetadata("企业介绍");

export default async function AboutPage() {
  await connection();
  const [site, company] = await Promise.all([readWebsite(), readCompany(true)]);
  const image = company?.featureAssetId ? `/api/v1/assets/${company.featureAssetId}` : "/studio/virtual-set-study.webp";
  const team = company?.team ?? [];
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
        <p>{company?.description || company?.summary || "企业详细介绍将在确认后更新。"}</p>
        <PrimaryButton href="/contact">商务合作 <StudioIcon name="arrowUpRight" size={16} /></PrimaryButton>
      </div>
    </section>
    {!!company?.capabilities.length && <section className={styles.section}><SectionHeading title="业务能力" />
      <div className={styles.directory}>{company.capabilities.map((item, index) =>
        <article key={index}><h3>{item.title}</h3><p>{item.detail}</p></article>)}</div>
    </section>}
    <section id="team" aria-label="团队成员" className={styles.section}>
      <SectionHeading title="团队成员" />
      {team.length ? <ul className={styles.teamGrid} role="list">{team.map((person) => <li key={person.id}>
        <SpotlightCard
          className={styles.teamCard}
          style={{ "--spotlight-card-surface": "var(--foreground)" } as CSSProperties}
          theme="dark"
          spotlightColor="#ffffff"
          intensity={0.15}
          spotlightSize={240}
          softness={0.7}
          shape="circle"
          borderGlow={0.6}
          proximity={80}
          smoothing={0.3}
          grain={0}
          ambient={false}
          flare
        >
          {person.portraitAssetId && <div className={styles.teamPortrait}>
            <Image alt="" fill unoptimized sizes="(max-width: 620px) 90vw, (max-width: 960px) 45vw, 30vw"
              src={`/api/v1/assets/${person.portraitAssetId}`} />
          </div>}
          <div className={styles.teamDetails}>
            <h3>{person.name}</h3>
            <p className={styles.teamRole}>{person.jobTitle}</p>
            {person.biography && <p className={styles.teamBio}>{person.biography}</p>}
            <Link href="/contact" className={styles.teamContact}>联系团队 <StudioIcon name="arrowUpRight" size={16} /></Link>
          </div>
        </SpotlightCard>
      </li>)}</ul> : <p className={styles.teamEmpty}>团队成员资料将在确认后上线。</p>}
    </section>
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
