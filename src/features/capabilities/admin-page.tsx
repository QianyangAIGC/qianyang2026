import "server-only";
import { requireAdminPage } from "@/server/studio/admin/page";
import { capabilityOptions, listAdminCapabilities } from "@/server/studio/capabilities";
import { CapabilityWorkspace } from "./admin";
import { capabilityTitles, type CapabilityKind } from "./contracts";
import ui from "@/components/admin/workspace.module.css";

export async function CapabilityAdminPage({ kind }: { kind: CapabilityKind }) {
  const { capabilities } = await requireAdminPage("content:read");
  const [initial, options] = await Promise.all([listAdminCapabilities(kind), capabilityOptions()]);
  return <>
    <div className={ui.pageTitle}><h1>{capabilityTitles[kind]}</h1></div>
    <CapabilityWorkspace {...{ kind, initial, options }} canWrite={capabilities.includes("content:write")}
      canPublish={capabilities.includes("content:publish")} />
  </>;
}
