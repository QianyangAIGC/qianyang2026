import { z } from "zod";
import { expectedVersion } from "@/features/admin/contracts";
import { revalidateProjectPages } from "@/server/studio/revalidate-projects";
import { getStudioDatabase } from "@/db/studio/client";
import { requireStudioAdmin } from "@/server/studio/admin/auth";
import { readAdminProject } from "@/server/studio/project-content";
import { adminFailure, adminOk, readAdminJson } from "@/server/studio/admin/http";
import { authorizedProjectService } from "@/server/studio/admin/project-service";

type Context = RouteContext<"/api/v1/admin/projects/[id]">;

export async function GET(_request: Request, context: Context) {
  try {
    await requireStudioAdmin("content:read");
    return adminOk(await readAdminProject(getStudioDatabase(), (await context.params).id));
  } catch (error) { return adminFailure(error); }
}

export async function PATCH(request: Request, context: Context) {
  try {
    const service = await authorizedProjectService(request, "content:write");
    const { id } = await context.params;
    const result = await service.updateProject(request, id, await readAdminJson(request, 512 * 1024));
    revalidateProjectPages();
    return adminOk(result);
  } catch (error) { return adminFailure(error); }
}

export async function DELETE(request: Request, context: Context) {
  try {
    const service = await authorizedProjectService(request, "content:delete");
    const { id } = await context.params;
    const body = z.strictObject({ expectedVersion }).parse(await readAdminJson(request));
    await service.deleteProject(request, id, body.expectedVersion);
    revalidateProjectPages();
    return adminOk({ deleted: true });
  } catch (error) { return adminFailure(error); }
}
