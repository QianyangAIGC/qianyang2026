import { adminFailure } from "@/server/studio/admin/http";
import { serveAsset } from "@/server/studio/assets/http";

export async function GET(request: Request, context: RouteContext<"/api/v1/assets/[id]">) {
  try {
    return await serveAsset(request, (await context.params).id, true);
  } catch (error) { return adminFailure(error); }
}
export const HEAD = GET;
