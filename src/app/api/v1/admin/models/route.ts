import { requireStudioAdmin, studioAuthService } from "@/server/studio/admin/auth";
import { adminFailure, adminOk, readAdminJson } from "@/server/studio/admin/http";
import { listAdminModels, writeModel } from "@/server/studio/showroom";

export async function GET() {
  try {
    await requireStudioAdmin("content:read");
    return adminOk(await listAdminModels());
  } catch (error) { return adminFailure(error); }
}

export async function POST(request: Request) {
  try {
    const actor = await studioAuthService.requireCapability(request, "content:write");
    return adminOk(await writeModel(actor, await readAdminJson(request, 128 * 1024)), 201);
  } catch (error) { return adminFailure(error); }
}
