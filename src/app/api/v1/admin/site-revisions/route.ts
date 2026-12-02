import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminFailure, adminOk, readAdminJson } from "@/server/studio/admin/http";
import { studioAuthService } from "@/server/studio/admin/auth";
import { applySettingsRevision, readSettingsWorkspace, saveSettingsDraft } from "@/server/studio/brand-settings";

export async function GET(request: Request) {
  try {
    await studioAuthService.requireCapability(request, "site:manage");
    return adminOk(await readSettingsWorkspace());
  } catch (error) { return adminFailure(error); }
}
export async function POST(request: Request) {
  try {
    const actor = await studioAuthService.requireCapability(request, "site:manage");
    return adminOk(await saveSettingsDraft(actor, await readAdminJson(request, 256_000)), 201);
  } catch (error) { return adminFailure(error); }
}
export async function PATCH(request: Request) {
  try {
    const actor = await studioAuthService.requireCapability(request, "site:manage");
    const { id, expectedVersion, action } = z.strictObject({ id: z.uuid(), expectedVersion: z.number().int().positive(), action: z.enum(["publish", "restore"]) })
      .parse(await readAdminJson(request, 2000));
    const result = await applySettingsRevision(actor, id, expectedVersion, action === "restore");
    for (const path of ["/", "/about", "/contact", "/assistant"]) revalidatePath(path);
    return adminOk(result);
  } catch (error) { return adminFailure(error); }
}
