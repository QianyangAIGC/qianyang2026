import { SiteEditor } from "@/features/brand/admin";
import styles from "@/components/admin/workspace.module.css";
import { requireAdminPage } from "@/server/studio/admin/page";
import { readSettingsWorkspace } from "@/server/studio/brand-settings";
import { readCategoryIcons } from "@/server/studio/project-categories";

export const metadata = { title: "网站设置" };

export default async function SettingsPage() {
  await requireAdminPage("site:manage");
  const [settings, icons] = await Promise.all([readSettingsWorkspace(), readCategoryIcons()]);
  return <>
    <div className={styles.pageTitle}><h1>网站设置</h1><p>配置首页媒体、企业宣传片、导航和商务联系方式。</p></div>
    <SiteEditor initial={settings} icons={icons} />
  </>;
}
