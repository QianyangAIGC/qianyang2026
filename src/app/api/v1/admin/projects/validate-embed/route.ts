import { studioAuthService } from "@/server/studio/admin/auth";
import { adminFailure, adminOk, readAdminJson } from "@/server/studio/admin/http";
import { parseStudioEmbed } from "@/server/studio/assets/embed";

export async function POST(request: Request) {
  try {
    await studioAuthService.requireCapability(request, "content:write");
    return adminOk(parseStudioEmbed(await readAdminJson(request)));
  } catch (error) { return adminFailure(error); }
}
