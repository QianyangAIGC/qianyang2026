import { studioAuthService } from "@/server/studio/admin/auth";
import { adminFailure } from "@/server/studio/admin/http";
import { serveAsset } from "@/server/studio/assets/http";
import { authorizeEngineeringDownload } from "@/server/studio/showroom";

export async function GET(request: Request, context: RouteContext<"/api/v1/showroom/[slug]/engineering">) {
  try {
    const actor = await studioAuthService.requireCapability(request, "assets:manage");
    const id = await authorizeEngineeringDownload(actor, (await context.params).slug);
    return await serveAsset(request, id, false);
  } catch (error) { return adminFailure(error); }
}
