import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { Header, Footer, OutlineButton, StudioIcon } from "@/components/studio/primitives";
import { isStudioIconName } from "@/lib/studio-icon-keys";
import type { BrandNavigation } from "./contracts";
import type { Presentation } from "./contracts";
import "@/components/studio/tokens.css";
import styles from "./brand.module.css";

const projectHome = { href: "/", label: "首页", area: "header", iconKey: null } as const;
const projectIndex = { href: "/projects", label: "商业作品", area: "header", iconKey: null } as const;

export type BrandSite = {
  siteTitle: string;
  logoAssetId: string | null;
  faviconAssetId?: string | null;
  email: string | null;
  socialLinks: { label: string; href: string }[];
  navigation: readonly BrandNavigation[];
  presentation?: Presentation;
};

export function BrandFrame({ children, site, current, mainClass }: {
  children: ReactNode; site: BrandSite | null; current?: string; mainClass?: string;
}) {
  const allLinks = site?.navigation ?? [projectHome, projectIndex];
  const name = site?.siteTitle || "AIGC Studio";
  const logo = site?.logoAssetId ? `/api/v1/assets/${site.logoAssetId}` : undefined;
  const header = allLinks.filter((item) => item.area === "header").map((item) => ({
    ...item, current: current === item.href,
    icon: item.iconKey && isStudioIconName(item.iconKey) ? item.iconKey : undefined,
  }));
  const brandColor = site?.presentation?.accent;
  return <div id="top" className={`studio-theme ${styles.site}`}
    style={brandColor ? { "--accent": brandColor } as CSSProperties : undefined}>
    {current !== "/" && site?.faviconAssetId && <link rel="icon" href={`/api/v1/assets/${site.faviconAssetId}`} />}
    <div className={styles.container}>
      <Header name={name} logo={logo} home="/" links={header} className={styles.header}
        action={<OutlineButton href="/projects#search" className={styles.searchLink} aria-label="搜索作品"><StudioIcon name="search" size={17} /></OutlineButton>} />
      <main className={mainClass}>{children}</main>
      <Footer name={name} logo={logo} home="/" label={site?.presentation?.footerText || "影视与数字艺术工作室"} links={allLinks.filter((item) => item.area === "footer")}
        contact={<div className={styles.footerContact}>
          {site?.email ? <a href={`mailto:${site.email}`}>{site.email}</a> : <Link href="/contact">商务合作 ↗</Link>}
          {site?.presentation?.phone && <p>{site.presentation.phone}</p>}
          {!!site?.socialLinks.length && <div aria-label="社交链接" className={styles.social}>
            {site.socialLinks.map(({ label, href }, index) => <a key={`${href}-${index}`} href={href} target="_blank" rel="noopener noreferrer">{label} ↗</a>)}
          </div>}
        </div>} />
    </div>
  </div>;
}
