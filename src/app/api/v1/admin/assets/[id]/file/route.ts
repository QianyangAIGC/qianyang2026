import { requireStudioAdmin } from "@/server/studio/admin/auth";
import { adminFailure } from "@/server/studio/admin/http";
import { serveAsset } from "@/server/studio/assets/http";

export async function GET(request: Request, context: RouteContext<"/api/v1/admin/assets/[id]/file">) {
  try {
    await requireStudioAdmin("assets:manage");
    return await serveAsset(request, (await context.params).id, false);
  } catch (error) { return adminFailure(error); }
}
export const HEAD = GET;
