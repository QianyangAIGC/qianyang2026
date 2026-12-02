import { ModelWorkspace } from "@/features/showroom/admin";
import ui from "@/components/admin/workspace.module.css";
import { requireAdminPage } from "@/server/studio/admin/page";
import { listAdminModels, showroomProjectOptions } from "@/server/studio/showroom";

export default async function ModelsPage() {
  const { capabilities } = await requireAdminPage("content:read");
  const [initial, projects] = await Promise.all([listAdminModels(), showroomProjectOptions()]);
  return <>
    <div className={ui.pageTitle}><h1>3D 资产</h1></div>
    <ModelWorkspace {...{ initial, projects }} canWrite={capabilities.includes("content:write")}
      canPublish={capabilities.includes("content:publish")} />
  </>;
}
