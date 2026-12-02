import { studioAuthService } from "@/server/studio/admin/auth";
import { parseStudioEmbed } from "@/server/studio/assets/embed";
import { adminFailure, adminOk, readAdminJson } from "@/server/studio/admin/http";

export async function POST(request: Request) {
  try {
    await studioAuthService.requireCapability(request, "assets:manage");
    return adminOk(parseStudioEmbed(await readAdminJson(request)));
  } catch (error) { return adminFailure(error); }
}
