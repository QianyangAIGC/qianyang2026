import { studioAuthService } from "@/server/studio/admin/auth";
import { adminFailure, adminOk, readAdminJson } from "@/server/studio/admin/http";
import { writeCategory } from "@/server/studio/project-categories";
import { revalidateProjectPages } from "@/server/studio/revalidate-projects";

type Context = RouteContext<"/api/v1/admin/categories/[id]">;

export async function PATCH(request: Request, context: Context) {
  try {
    const actor = await studioAuthService.requireCapability(request, "content:write");
    const { id } = await context.params;
    const result = await writeCategory(actor, "update", id, await readAdminJson(request));
    revalidateProjectPages();
    return adminOk(result);
  } catch (error) { return adminFailure(error); }
}

export async function DELETE(request: Request, context: Context) {
  try {
    const actor = await studioAuthService.requireCapability(request, "content:delete");
    const result = await writeCategory(actor, "delete", (await context.params).id);
    revalidateProjectPages();
    return adminOk(result);
  } catch (error) { return adminFailure(error); }
}
