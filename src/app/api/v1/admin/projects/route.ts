import { projectQuery } from "@/features/admin/contracts";
import { requireStudioAdmin } from "@/server/studio/admin/auth";
import { readAdminProjectPage } from "@/server/studio/admin/data";
import { adminFailure, adminOk, readAdminJson } from "@/server/studio/admin/http";
import { authorizedProjectService } from "@/server/studio/admin/project-service";

export async function GET(request: Request) {
  try {
    await requireStudioAdmin("content:read");
    const query = projectQuery.parse(Object.fromEntries(new URL(request.url).searchParams));
    return adminOk(await readAdminProjectPage(query));
  } catch (error) { return adminFailure(error); }
}

export async function POST(request: Request) {
  try {
    const service = await authorizedProjectService(request, "content:write");
    return adminOk(await service.createProject(request, await readAdminJson(request, 512 * 1024)), 201);
  } catch (error) { return adminFailure(error); }
}
