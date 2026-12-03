import { ArrowUpRight, Box } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";
import { BrandFrame } from "@/features/brand/public-shell";
import brand from "@/features/brand/brand.module.css";
import { modelCategories, modelCategory } from "@/features/showroom/contracts";
import styles from "@/features/showroom/showroom.module.css";
import { brandMetadata, readWebsite } from "@/server/studio/brand-public";
import { listShowroom } from "@/server/studio/showroom";

export const generateMetadata = () => brandMetadata("3D 展厅");

export default async function ShowroomPage({ searchParams }: { searchParams: Promise<{ category?: string }> }) {
  await connection();
  const category = modelCategory.safeParse((await searchParams).category).data;
  const [site, models] = await Promise.all([readWebsite(), listShowroom(category)]);
  return <BrandFrame site={site} current="/showroom" mainClass={brand.secondary}>
    <header className={brand.pageTitle}>
      <span className={brand.eyebrow}>Digital Showroom</span><h1>3D 数字展厅</h1>
      <p>从角色与道具到虚拟场景，查看可公开展示的数字资产和工程细节。</p>
    </header>
    <nav className={styles.filters} aria-label="展品分类">
      <Link href="/showroom" aria-current={category ? undefined : "page"} scroll={false}>全部</Link>
      {Object.entries(modelCategories).map(([key, label]) => <Link key={key} href={`/showroom?category=${key}`}
        aria-current={category === key ? "page" : undefined} scroll={false}>{label}</Link>)}
    </nav>
    {models.length ? <div className={styles.list}>{models.map((model) => <article key={model.slug} className={styles.card}>
      <Link href={`/showroom/${model.slug}`}>
        <div className={styles.cardMedia}>{model.posterId
          ? <Image src={`/api/v1/assets/${model.posterId}`} alt="" unoptimized width={1120} height={630} />
          : <Box aria-hidden size={36} strokeWidth={1} />}</div>
        <div className={styles.cardCopy}><div><small>{modelCategories[model.category]}</small><h2>{model.title}</h2></div>
          <ArrowUpRight aria-hidden size={20} /></div>
      </Link>
    </article>)}</div> : <p role="status" className={brand.empty}>暂无符合条件的公开展品。</p>}
  </BrandFrame>;
}
