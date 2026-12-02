import { studioAuthService } from "@/server/studio/admin/auth";
import { finishUpload } from "@/server/studio/assets/service";
import { adminFailure, adminOk } from "@/server/studio/admin/http";

export async function POST(request: Request, context: RouteContext<"/api/v1/admin/assets/[id]/complete">) {
  try {
    const actor = await studioAuthService.requireCapability(request, "assets:manage");
    return adminOk(await finishUpload((await context.params).id, actor));
  } catch (error) { return adminFailure(error); }
}
