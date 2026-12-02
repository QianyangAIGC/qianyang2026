import { requireStudioAdmin, studioAuthService } from "@/server/studio/admin/auth";
import { listEmbeds, saveEmbed } from "@/server/studio/assets/embed";
import { adminFailure, adminOk, readAdminJson } from "@/server/studio/admin/http";

export async function GET() {
  try {
    await requireStudioAdmin("assets:manage");
    return adminOk(await listEmbeds());
  } catch (error) { return adminFailure(error); }
}
export async function POST(request: Request) {
  try {
    const actor = await studioAuthService.requireCapability(request, "assets:manage");
    return adminOk(await saveEmbed(await readAdminJson(request), actor), 201);
  } catch (error) { return adminFailure(error); }
}
