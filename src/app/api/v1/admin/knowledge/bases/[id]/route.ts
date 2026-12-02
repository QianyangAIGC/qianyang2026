import { z } from "zod";
import { expectedVersion } from "@/features/admin/contracts";
import { studioAuthService } from "@/server/studio/admin/auth";
import { adminFailure, adminOk, readAdminJson } from "@/server/studio/admin/http";
import { saveKnowledgeBase } from "@/server/studio/knowledge/service";

export async function PUT(request: Request, context: RouteContext<"/api/v1/admin/knowledge/bases/[id]">) {
  try {
    const actor = await studioAuthService.requireCapability(request, "knowledge:manage");
    const id = z.uuid().parse((await context.params).id);
    const { data, version } = z.strictObject({ data: z.unknown(), version: expectedVersion }).parse(await readAdminJson(request));
    return adminOk(await saveKnowledgeBase(actor, data, { id, version }));
  } catch (error) { return adminFailure(error); }
}
