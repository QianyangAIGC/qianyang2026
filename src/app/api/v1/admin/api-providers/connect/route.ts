import { studioAuthService } from "@/server/studio/admin/auth";
import { adminFailure, adminOk, readAdminJson } from "@/server/studio/admin/http";
import { aiGateway } from "@/server/studio/ai/gateway";

export async function POST(request: Request) {
  try {
    const actor = await studioAuthService.requireCapability(request, "ai:configure");
    return adminOk(await aiGateway.testConnection(actor, await readAdminJson(request), request.signal));
  } catch (error) { return adminFailure(error); }
}
