import ui from "@/components/admin/workspace.module.css";
import { KnowledgeWorkspace } from "@/features/knowledge/admin";
import { requireAdminPage } from "@/server/studio/admin/page";
import { listKnowledge } from "@/server/studio/knowledge/service";

export default async function KnowledgePage() {
  const principal = await requireAdminPage("knowledge:manage");
  const initial = await listKnowledge();
  return <><div className={ui.pageTitle}><h1>企业知识库</h1></div>
    <KnowledgeWorkspace initial={initial} canUpload={principal.capabilities.includes("assets:manage")} /></>;
}
