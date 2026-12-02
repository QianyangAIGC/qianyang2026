import { capabilityKind } from "@/features/capabilities/contracts";
import { adminFailure, adminOk, readAdminJson } from "@/server/studio/admin/http";
import { requireStudioAdmin, studioAuthService } from "@/server/studio/admin/auth";
import { listAdminCapabilities, saveCapability } from "@/server/studio/capabilities";

type Context = RouteContext<"/api/v1/admin/capabilities/[kind]">;

export async function GET(_request: Request, context: Context) {
  try {
    await requireStudioAdmin("content:read");
    return adminOk(await listAdminCapabilities(capabilityKind.parse((await context.params).kind)));
  } catch (error) { return adminFailure(error); }
}

export async function POST(request: Request, context: Context) {
  try {
    const actor = await studioAuthService.requireCapability(request, "content:write");
    const kind = capabilityKind.parse((await context.params).kind);
    return adminOk(await saveCapability(actor, kind, await readAdminJson(request, 512 * 1024)), 201);
  } catch (error) { return adminFailure(error); }
}
