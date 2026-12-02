import { CompanyEditor } from "@/features/brand/admin";
import styles from "@/components/admin/workspace.module.css";
import { requireAdminPage } from "@/server/studio/admin/page";
import { readCompany } from "@/server/studio/company-content";

export const metadata = { title: "企业信息" };

export default async function CompanyPage() {
  await requireAdminPage("site:manage");
  return <>
    <div className={styles.pageTitle}><h1>企业信息</h1><p>管理官网简介、能力、历程及获准公开的团队和资质。</p></div>
    <CompanyEditor initial={await readCompany()} />
  </>;
}
