import { requireAdminPage } from "@/server/studio/admin/page";
import { readAdminProjectPage } from "@/server/studio/admin/data";
import styles from "@/components/admin/workspace.module.css";
import { ProjectWorkspace } from "@/features/admin/project-workspace";
import { readCategories } from "@/server/studio/project-categories";

export const metadata = { title: "作品管理" };

export default async function ProjectsPage() {
  const { capabilities } = await requireAdminPage("content:read");
  const [initial, categories] = await Promise.all([readAdminProjectPage({ q: "", status: "all", page: 1 }), readCategories()]);
  return <>
    <div className={styles.pageTitle}><h1>作品管理</h1><p>管理作品资料、内容区块和发布状态。</p></div>
    <ProjectWorkspace initial={initial} categories={categories} canWrite={capabilities.includes("content:write")}
      canPublish={capabilities.includes("content:publish")} canDelete={capabilities.includes("content:delete")} />
  </>;
}
