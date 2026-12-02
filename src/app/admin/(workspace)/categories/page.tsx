import { requireAdminPage } from "@/server/studio/admin/page";
import { readCategories, readCategoryIcons } from "@/server/studio/project-categories";
import { CategoryWorkspace } from "@/features/admin/category-workspace";
import styles from "@/components/admin/workspace.module.css";

export const metadata = { title: "作品分类" };

export default async function CategoriesPage() {
  const { capabilities } = await requireAdminPage("content:read");
  const [categories, icons] = await Promise.all([readCategories(), readCategoryIcons()]);
  return <>
    <div className={styles.pageTitle}><h1>作品分类</h1><p>管理分类图标、展示顺序和公开筛选状态。</p></div>
    <CategoryWorkspace initial={categories} icons={icons} canWrite={capabilities.includes("content:write")} canDelete={capabilities.includes("content:delete")} />
  </>;
}
