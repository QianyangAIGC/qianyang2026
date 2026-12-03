import { connection } from "next/server";
import { pagePath } from "@/features/ai-profiles/contracts";
import { AdvisorWorkspace } from "@/features/assistant/workspace";
import { BrandFrame } from "@/features/brand/public-shell";
import styles from "@/features/brand/brand.module.css";
import { brandMetadata, readWebsite } from "@/server/studio/brand-public";
import { readAdvisorPageContext } from "@/server/studio/knowledge/grounding";

export const generateMetadata = () => brandMetadata("企业 AI 顾问");

export default async function AssistantPage({ searchParams }: PageProps<"/assistant">) {
  await connection();
  const path = pagePath.safeParse((await searchParams).from).data;
  const context = path && /^\/(?:projects|services|showroom)\/[a-z0-9-]+$/.test(path) ? path : undefined;
  const [site, authorizedPage] = await Promise.all([readWebsite(), readAdvisorPageContext(context)]);
  return <BrandFrame site={site} current="/assistant" mainClass={styles.secondary}>
    <header className={styles.pageTitle}><span className={styles.eyebrow}>企业 AI 顾问</span>
      <h1 lang="en">Let&apos;s Build Your Next Project.</h1><p>了解工作室的服务与案例，或一起梳理您的项目需求。</p>
    </header>
    <AdvisorWorkspace pagePath={authorizedPage?.path} />
  </BrandFrame>;
}
