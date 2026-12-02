import ui from "@/components/admin/workspace.module.css";
import { LeadsWorkspace } from "@/features/leads/workspace";
import { requireAdminPage } from "@/server/studio/admin/page";
import { listLeads } from "@/server/studio/leads";

export default async function LeadsPage() {
  await requireAdminPage("leads:read");
  return <><div className={ui.pageTitle}><h1>商务需求</h1></div><LeadsWorkspace initial={await listLeads()} /></>;
}
