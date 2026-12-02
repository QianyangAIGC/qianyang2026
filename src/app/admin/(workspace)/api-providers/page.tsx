import { AIProviderWorkspace } from "@/features/ai-gateway/admin";
import ui from "@/components/admin/workspace.module.css";
import { requireAdminPage } from "@/server/studio/admin/page";
import { listProviders } from "@/server/studio/ai/providers";

export default async function AIProviderPage() {
  await requireAdminPage("ai:configure");
  const initial = await listProviders();
  return <><div className={ui.pageTitle}><h1>API 配置</h1></div><AIProviderWorkspace initial={initial} /></>;
}
