import { requireStudioAdmin, studioAuthService } from "@/server/studio/admin/auth";
import { assetQuerySchema } from "@/features/assets/contracts";
import { listAssets, startUpload } from "@/server/studio/assets/service";
import { adminFailure, adminOk, readAdminJson } from "@/server/studio/admin/http";

export async function GET(request: Request) {
  try {
    await requireStudioAdmin("assets:manage");
    return adminOk(await listAssets(assetQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams))));
  } catch (error) { return adminFailure(error); }
}
export async function POST(request: Request) {
  try {
    const actor = await studioAuthService.requireCapability(request, "assets:manage");
    return adminOk(await startUpload(await readAdminJson(request), actor), 201);
  } catch (error) { return adminFailure(error); }
}
