import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";
import { PrimaryButton, StudioIcon } from "@/components/studio/primitives";
import { BrandFrame } from "@/features/brand/public-shell";
import brand from "@/features/brand/brand.module.css";
import styles from "@/features/capabilities/capabilities.module.css";
import { brandMetadata, readWebsite } from "@/server/studio/brand-public";
import { publicServices } from "@/server/studio/capabilities";

export const generateMetadata = () => brandMetadata("企业服务");

export default async function ServicesPage() {
  await connection();
  const [site, services] = await Promise.all([readWebsite(), publicServices()]);
  return <BrandFrame site={site} current="/services" mainClass={brand.secondary}>
    <header className={brand.pageTitle}><span className={brand.eyebrow}>Services</span><h1>企业服务</h1>
      <p>AIGC 影视、品牌广告、3D 数字艺术与 AI 技术应用。</p>
    </header>
    {services.length ? <div className={styles.catalog}>{services.map((item) => <article key={item.slug}>
      <Link href={`/services/${item.slug}`}>
        {item.coverAssetId && <Image className={styles.cover} alt="" width={1000} height={625} unoptimized src={`/api/v1/assets/${item.coverAssetId}`} />}
        <div className={styles.cardLabel}><h2>{item.title}</h2><StudioIcon name="arrowUpRight" /></div>
        {item.summary && <p>{item.summary}</p>}
      </Link>
    </article>)}</div> : <p className={brand.empty}>暂无已发布的服务详情。</p>}
    <PrimaryButton href="/contact">商务咨询 <StudioIcon name="arrowUpRight" size={16} /></PrimaryButton>
  </BrandFrame>;
}
