import { z } from "zod";
import { expectedVersion } from "@/features/admin/contracts";
import { adminFailure, adminOk, readAdminJson } from "@/server/studio/admin/http";
import { authorizedProjectService } from "@/server/studio/admin/project-service";
import { revalidateProjectPages } from "@/server/studio/revalidate-projects";

export async function POST(request: Request, context: RouteContext<"/api/v1/admin/projects/[id]/status">) {
  try {
    const service = await authorizedProjectService(request, "content:publish");
    const { id } = await context.params;
    const body = z.strictObject({ expectedVersion, action: z.enum(["publish", "hide", "withdraw"]) }).parse(await readAdminJson(request));
    const transitions = { publish: service.publishProject, hide: service.hideProject, withdraw: service.withdrawProject };
    const result = await transitions[body.action](request, id, body.expectedVersion);
    revalidateProjectPages();
    return adminOk(result);
  } catch (error) { return adminFailure(error); }
}
