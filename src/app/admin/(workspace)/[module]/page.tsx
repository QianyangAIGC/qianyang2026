import Link from "next/link";
import { notFound } from "next/navigation";
import styles from "@/components/admin/workspace.module.css";
import { EmptyState } from "@/components/studio/primitives";
import { StatusIndicator } from "@/components/admin/controls";
import { adminEntries } from "@/features/admin/navigation";
import { requireAdminPage } from "@/server/studio/admin/page";

export default async function ModulePage({ params }: PageProps<"/admin/[module]">) {
  await requireAdminPage();
  const { module } = await params;
  const entry = adminEntries.find((candidate) => candidate.path === module);
  if (!entry || entry.state === "active") notFound();
  return <>
    <div className={styles.pageTitle}><h1>{entry.title}</h1><p>{entry.description}</p></div>
    <EmptyState title="该模块待开发" description="模块入口已建立。可以返回企业控制台或进入作品管理。"
      action={<div className={styles.actions}><StatusIndicator state="pending" /><Link className={styles.button} href="/admin">返回企业控制台</Link></div>} />
  </>;
}
