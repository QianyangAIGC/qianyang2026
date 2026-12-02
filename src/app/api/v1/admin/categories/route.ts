import { requireStudioAdmin, studioAuthService } from "@/server/studio/admin/auth";
import { adminFailure, adminOk, readAdminJson } from "@/server/studio/admin/http";
import { readCategories, writeCategory } from "@/server/studio/project-categories";
import { revalidateProjectPages } from "@/server/studio/revalidate-projects";

export async function GET() {
  try {
    await requireStudioAdmin("content:read");
    return adminOk(await readCategories());
  } catch (error) { return adminFailure(error); }
}

export async function POST(request: Request) {
  try {
    const actor = await studioAuthService.requireCapability(request, "content:write");
    const result = await writeCategory(actor, "create", undefined, await readAdminJson(request));
    revalidateProjectPages();
    return adminOk(result, 201);
  } catch (error) { return adminFailure(error); }
}
