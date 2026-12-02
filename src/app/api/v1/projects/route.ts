import { publicProjectQuery } from "@/features/studio-content/public-contract";
import { readPublicProjects } from "@/server/studio/public-projects";
import { adminFailure } from "@/server/studio/admin/http";

export async function GET(request: Request) {
  try {
    const options = publicProjectQuery.parse(Object.fromEntries(new URL(request.url).searchParams));
    return Response.json({ data: await readPublicProjects(options) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return adminFailure(error); }
}
