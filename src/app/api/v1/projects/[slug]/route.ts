import { adminFailure } from "@/server/studio/admin/http";
import { readPublicProject } from "@/server/studio/public-projects";

export async function GET(_request: Request, context: RouteContext<"/api/v1/projects/[slug]">) {
  const headers = { "Cache-Control": "no-store" };
  try {
    const project = await readPublicProject((await context.params).slug);
    return project ? Response.json({ data: project }, { headers })
      : Response.json({ error: { code: "NOT_FOUND", message: "作品不存在。" } }, { status: 404, headers });
  } catch (error) { return adminFailure(error); }
}
