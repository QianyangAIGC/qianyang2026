import { requireStudioAdmin, studioAuthService } from "@/server/studio/admin/auth";
import { assetMetadataSchema } from "@/features/assets/contracts";
import { assetReferences, deleteAsset, updateAsset } from "@/server/studio/assets/service";
import { adminFailure, adminOk, readAdminJson } from "@/server/studio/admin/http";

export async function GET(_request: Request, context: RouteContext<"/api/v1/admin/assets/[id]">) {
  try {
    await requireStudioAdmin("assets:manage");
    return adminOk(await assetReferences((await context.params).id));
  } catch (error) { return adminFailure(error); }
}
export async function PATCH(request: Request, context: RouteContext<"/api/v1/admin/assets/[id]">) {
  try {
    const actor = await studioAuthService.requireCapability(request, "assets:manage");
    return adminOk(await updateAsset((await context.params).id, assetMetadataSchema.parse(await readAdminJson(request)), actor));
  } catch (error) { return adminFailure(error); }
}
export async function DELETE(request: Request, context: RouteContext<"/api/v1/admin/assets/[id]">) {
  try {
    const actor = await studioAuthService.requireCapability(request, "assets:manage");
    const result = await deleteAsset((await context.params).id, actor);
    return adminOk(result, result.cleaned ? 200 : 202);
  } catch (error) { return adminFailure(error); }
}
