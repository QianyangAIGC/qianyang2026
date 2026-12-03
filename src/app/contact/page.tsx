import { connection } from "next/server";
import { StudioIcon } from "@/components/studio/primitives";
import { BrandFrame } from "@/features/brand/public-shell";
import styles from "@/features/brand/brand.module.css";
import { brandMetadata, readWebsite } from "@/server/studio/brand-public";
import { ContactForm } from "@/features/leads/contact-form";

export const generateMetadata = () => brandMetadata("商务合作");

export default async function ContactPage() {
  await connection();
  const site = await readWebsite();
  return <BrandFrame site={site} current="/contact" mainClass={styles.secondary}>
    <header className={styles.pageTitle}><span className={styles.eyebrow}>Business inquiries</span><h1>商务合作</h1>
      <p>{site?.presentation.businessText || "欢迎沟通企业影片、品牌广告、虚拟制作与数字艺术项目。"}</p>
    </header>
    <ContactForm />
    {site?.email ? <div className={styles.collaborate}>
      <h2>联系工作室</h2><a href={`mailto:${site.email}`}>{site.email} <StudioIcon name="arrowUpRight" size={17} /></a>
    </div> : <p className={styles.empty}>商务邮箱暂未公开。</p>}
    {site?.presentation.phone && <p>电话 {site.presentation.phone}</p>}
    {site?.presentation.address && <p>地址 {site.presentation.address}</p>}
    {!!site?.socialLinks.length && <div className={styles.social} aria-label="社交链接">
      {site.socialLinks.map((item, index) => <a key={index} href={item.href} target="_blank" rel="noopener noreferrer">{item.label} ↗</a>)}
    </div>}
  </BrandFrame>;
}
