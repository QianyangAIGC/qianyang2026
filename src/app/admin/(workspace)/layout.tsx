import { readBrandName } from "@/server/studio/brand-public";
import { AdminLayout } from "@/components/admin/workspace";
import { requireAdminPage } from "@/server/studio/admin/page";

export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  const { displayName } = await requireAdminPage();
  return <AdminLayout displayName={displayName} brandName={await readBrandName()}>{children}</AdminLayout>;
}
