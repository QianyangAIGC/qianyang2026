import { adminFailure } from "@/server/studio/admin/http";
import { publicService } from "@/server/studio/capabilities";

export async function GET(_request: Request, context: RouteContext<"/api/v1/services/[slug]">) {
  try {
    const result = await publicService((await context.params).slug);
    const headers = { "Cache-Control": "no-store" };
    if (!result) return Response.json({ error: { code: "NOT_FOUND", message: "企业服务不存在。" } }, { status: 404, headers });
    return Response.json({ data: result }, { headers });
  } catch (error) { return adminFailure(error); }
}
