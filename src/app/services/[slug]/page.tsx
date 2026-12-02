import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { OutlineButton, PrimaryButton, SectionHeading, StudioIcon } from "@/components/studio/primitives";
import { BrandFrame } from "@/features/brand/public-shell";
import brand from "@/features/brand/brand.module.css";
import styles from "@/features/capabilities/capabilities.module.css";
import { ProjectBlocks } from "@/features/studio-content/block-renderers";
import { readWebsite } from "@/server/studio/brand-public";
import { publicService } from "@/server/studio/capabilities";

function ServiceList({ title, items }: { title: string; items: string[] }) {
  return items.length > 0 && <section><h2 className={styles.heading}>{title}</h2>
    <ul className={styles.dataList}>{items.map((line, index) => <li key={index}>{line}</li>)}</ul>
  </section>;
}

export default async function ServicePage({ params }: PageProps<"/services/[slug]">) {
  await connection();
  const [site, service] = await Promise.all([readWebsite(), publicService((await params).slug)]);
  if (!service) notFound();
  const { details } = service;
  return <BrandFrame site={site} current="/services" mainClass={brand.secondary}>
    <header className={brand.pageTitle}><span className={brand.eyebrow}>企业服务</span><h1>{service.title}</h1>
      {service.summary && <p>{service.summary}</p>}
    </header>
    {service.coverAssetId && <Image className={styles.cover} alt="" width={1600} height={960} unoptimized src={`/api/v1/assets/${service.coverAssetId}`} />}
    <div className={styles.spread}>
      <aside className={styles.side}>
        <ServiceList title="适用场景" items={details.scenes} />
        <ServiceList title="服务内容" items={details.offerings} />
        <ServiceList title="交付形式" items={details.deliverables} />
        <ServiceList title="技术优势" items={details.strengths} />
        <div><PrimaryButton href="/contact">商务咨询 <StudioIcon name="arrowUpRight" size={16} /></PrimaryButton></div>
        <div><OutlineButton href={`/assistant?from=${encodeURIComponent(`/services/${service.slug}`)}`}>向企业顾问咨询此服务 ↗</OutlineButton></div>
      </aside>
      <div className={styles.side}>
        {details.description && <section><SectionHeading title="业务介绍" /><p className={styles.copy}>{details.description}</p></section>}
        {details.workflow.length > 0 && <section><h2 className={styles.heading}>制作流程</h2><ol className={styles.steps}>
          {details.workflow.map((step, index) => <li key={index}><strong>{step.title}</strong>{step.detail && <p>{step.detail}</p>}</li>)}
        </ol></section>}
        <ProjectBlocks blocks={service.blocks} />
      </div>
    </div>
    {service.cases.length > 0 && <section className={brand.section}><SectionHeading title="关联商业案例" />
      <div className={styles.catalog}>{service.cases.map((item) => <article key={item.slug}>
        <Link href={`/projects/${item.slug}`}><div className={styles.cardLabel}><h3>{item.title}</h3><StudioIcon name="arrowUpRight" /></div>
          {item.summary && <p>{item.summary}</p>}</Link>
      </article>)}</div>
    </section>}
    <OutlineButton href="/services">全部服务 <StudioIcon name="arrowRight" size={16} /></OutlineButton>
  </BrandFrame>;
}
