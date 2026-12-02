import Link from "next/link";
import { StudioIcon } from "@/components/studio/primitives";
import { StatusIndicator } from "@/components/admin/controls";
import styles from "@/components/admin/workspace.module.css";
import { requireAdminPage } from "@/server/studio/admin/page";
import { readAdminDashboard } from "@/server/studio/admin/data";

export const metadata = { title: "企业控制台" };

export default async function AdminPage() {
  const { displayName, capabilities } = await requireAdminPage();
  const stats = await readAdminDashboard();
  const metrics = [
    { label: "作品总数", value: stats.projectTotal, note: "草稿、已发布和已隐藏", icon: "film" },
    { label: "已发布项目", value: stats.publishedTotal, note: "当前发布状态", icon: "arrowUpRight" },
    { label: "数字资产", value: stats.assetTotal, note: `3D 展厅资产索引 ${stats.modelTotal} 条`, icon: "image" },
    { label: "企业知识库", value: stats.knowledgeTotal, note: "已建立的知识库", icon: "layers" },
  ] as const;
  return <>
    <div className={styles.pageTitle}><h1>企业控制台</h1><p>{displayName}，在这里查看网站内容、素材和企业顾问的配置状态。</p></div>
    <dl className={styles.summaryGrid}>{metrics.map((metric) => <div className={styles.metric} key={metric.label}>
      <StudioIcon name={metric.icon} /><dt>{metric.label}</dt><dd>{metric.value}</dd><small>{metric.note}</small>
    </div>)}</dl>
    <div className={styles.operations}>
      <section className={styles.panel}><h2>作品工作区</h2><p>建立作品草稿、选择公开封面并管理发布状态。</p>
        {capabilities.includes("content:read") && <Link className={styles.button} data-kind="primary" href="/admin/projects">进入作品管理 <StudioIcon name="arrowUpRight" size={16} /></Link>}
      </section>
      <section className={styles.panel}><h2>AI 配置状态</h2>
        <p><StatusIndicator state={stats.ai.availableProfiles ? "enabled" : "pending"}>{stats.ai.availableProfiles ? "已有启用配置" : "暂无可用配置"}</StatusIndicator></p>
        <p className={styles.subtle}>启用提供方 {stats.ai.enabledProviders} 个 · 已发布且启用的顾问范式 {stats.ai.availableProfiles} 个。</p>
        <p className={styles.subtle}>状态基于数据库配置，连接测试待开发。</p>
      </section>
    </div>
  </>;
}
