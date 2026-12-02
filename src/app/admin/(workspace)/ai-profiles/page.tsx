import ui from "@/components/admin/workspace.module.css";
import { ProfilesWorkspace } from "@/features/ai-profiles/admin";
import { requireAdminPage } from "@/server/studio/admin/page";
import { profileWorkspace } from "@/server/studio/ai/profiles";

export default async function AiProfilesPage() {
  const actor = await requireAdminPage("ai:configure");
  return <><div className={ui.pageTitle}><h1>AI 回答范式</h1></div><ProfilesWorkspace initial={await profileWorkspace(actor)} /></>;
}
