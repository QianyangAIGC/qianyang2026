import { connection } from "next/server";
import type { Metadata } from "next";
import { BrandHome } from "@/features/brand/home";
import { readWebsite } from "@/server/studio/brand-public";

export async function generateMetadata(): Promise<Metadata> {
  await connection();
  const site = await readWebsite().catch(() => null);
  const title = site?.presentation.seoTitle || (site?.siteTitle ? `${site.siteTitle} · 影视与数字艺术` : "AIGC Studio · 影视与数字艺术");
  const description = site?.presentation.seoDescription || site?.defaultDescription || "面向企业与品牌的 AIGC 影视、商业广告、3D 数字艺术和虚拟制作。";
  const origin = URL.parse(process.env.STUDIO_PUBLIC_ORIGIN || process.env.STUDIO_ADMIN_ORIGIN || "");
  const metadataBase = origin && ["https:", "http:"].includes(origin.protocol) ? new URL(origin.origin) : undefined;
  return { title, description, metadataBase, robots: { index: site?.presentation.robotsIndex ?? true, follow: true },
    icons: site?.faviconAssetId ? { icon: `/api/v1/assets/${site.faviconAssetId}` } : undefined,
    openGraph: { title, description, images: site?.ogAssetId ? [`/api/v1/assets/${site.ogAssetId}`] : [] } };
}

export default async function Home() {
  await connection();
  return <BrandHome />;
}
