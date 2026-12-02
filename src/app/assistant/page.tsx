import { connection } from "next/server";
import { pagePath } from "@/features/ai-profiles/contracts";
import { AdvisorChat } from "@/features/assistant/chat";
import { BrandFrame } from "@/features/brand/public-shell";
import styles from "@/features/brand/brand.module.css";
import { publicAdvisorModes } from "@/server/studio/ai/public-advisor";
import { readWebsite } from "@/server/studio/brand-public";
import { readAdvisorPageContext } from "@/server/studio/knowledge/grounding";

export const metadata = { title: "企业 AI 顾问 · AIGC Studio" };

export default async function AssistantPage({ searchParams }: PageProps<"/assistant">) {
  await connection();
  const path = pagePath.safeParse((await searchParams).from).data;
  const context = path && /^\/(?:projects|services|showroom)\/[a-z0-9-]+$/.test(path) ? path : undefined;
  const [site, modes, authorizedPage] = await Promise.all([readWebsite(), publicAdvisorModes(), readAdvisorPageContext(context)]);
  return <BrandFrame site={site} current="/assistant" mainClass={styles.secondary}>
    <header className={styles.pageTitle}><span className={styles.eyebrow}>企业 AI 顾问</span>
      <h1 lang="en">Let&apos;s Build Your Next Project.</h1><p>了解工作室的服务与案例，或一起梳理您的项目需求。</p>
    </header>
    <AdvisorChat modes={modes} pagePath={authorizedPage?.path} />
  </BrandFrame>;
}
