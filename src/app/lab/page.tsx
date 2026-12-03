import { connection } from "next/server";
import { SafeEmbed } from "@/components/studio/safe-embed";
import { BrandFrame } from "@/features/brand/public-shell";
import brand from "@/features/brand/brand.module.css";
import styles from "@/features/capabilities/capabilities.module.css";
import { ComparisonDemo, ExposureDemo, LiveConcept, WorkflowDemo } from "@/features/capabilities/lab-widgets";
import { GlbVerification } from "@/features/verification/glb";
import { brandMetadata, readWebsite } from "@/server/studio/brand-public";
import { publicDemos } from "@/server/studio/capabilities";
import { isLiveLabConfigured } from "@/server/studio/lab-ai";

export const generateMetadata = () => brandMetadata("Experience Lab");
type Demo = Awaited<ReturnType<typeof publicDemos>>[number];

function Experience({ item, configured }: { item: Demo; configured: boolean }) {
  const { config, primaryAssetId, secondaryAssetId, title } = item;
  switch (config.kind) {
    case "comparison": return primaryAssetId && secondaryAssetId && <ComparisonDemo before={config.before} after={config.after}
      first={primaryAssetId} second={secondaryAssetId} />;
    case "model": return primaryAssetId && <GlbVerification label="体验模型" interactive src={`/api/v1/assets/${primaryAssetId}`} />;
    case "workflow": case "ai_workflow": return <WorkflowDemo items={config.steps} />;
    case "parameters": return primaryAssetId && <ExposureDemo image={primaryAssetId} initial={config.initial} />;
    case "embed": return <SafeEmbed title={title} mode="iframe" sourceUrl={config.source} />;
    case "live_ai": return <LiveConcept slug={item.slug} configured={configured} />;
  }
}

const modeLabel = { comparison: "本地交互 · 图片对比", model: "本地交互 · 3D", workflow: "静态制作流程", ai_workflow: "静态 AI 工作流",
  parameters: "本地交互 · 曝光模拟", embed: "授权第三方工具", live_ai: "实时 AI 生成" };

export default async function LabPage() {
  await connection();
  const [site, demos] = await Promise.all([readWebsite(), publicDemos()]);
  const configured = isLiveLabConfigured();
  return <BrandFrame site={site} current="/lab" mainClass={brand.secondary}>
    <header className={brand.pageTitle}><span className={brand.eyebrow}>互动体验</span><h1 lang="en">Experience Lab</h1>
      <p>探索工作室的图像、实时场景、制作流程与 AI 应用。</p>
    </header>
    {demos.length ? <div className={styles.entries}>{demos.map((demo) => <article className={styles.entry} id={demo.slug} key={demo.slug}>
      <span className={styles.badge}>{modeLabel[demo.config.kind]}</span>
      <h2>{demo.title}</h2>
      {demo.summary && <p className={styles.copy}>{demo.summary}</p>}
      <div className={styles.entryBody}><Experience item={demo} configured={configured} /></div>
    </article>)}</div> : <p className={brand.empty}>暂无公开的互动体验。</p>}
  </BrandFrame>;
}
