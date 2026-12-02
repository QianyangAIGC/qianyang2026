import { adminFailure, adminOk, readAdminJson } from "@/server/studio/admin/http";
import { generateLabConcept } from "@/server/studio/lab-ai";

export async function POST(request: Request, context: RouteContext<"/api/v1/lab/[slug]/generate">) {
  try {
    const { slug } = await context.params;
    return adminOk(await generateLabConcept(request, slug, await readAdminJson(request, 4096)));
  } catch (error) {
    const response = adminFailure(error);
    if (response.status === 429) {
      const now = new Date();
      const midnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
      response.headers.set("Retry-After", String(Math.ceil((midnight - now.getTime()) / 1000)));
    }
    return response;
  }
}
