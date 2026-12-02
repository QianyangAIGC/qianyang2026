import { z } from "zod";
import { expectedVersion } from "@/features/admin/contracts";
import { requireStudioAdmin, studioAuthService } from "@/server/studio/admin/auth";
import { adminFailure, adminOk, readAdminJson } from "@/server/studio/admin/http";
import { changeKnowledgeDocument, listKnowledgeRevisions, saveKnowledgeDocument } from "@/server/studio/knowledge/service";

type Context = RouteContext<"/api/v1/admin/knowledge/documents/[id]">;

export async function GET(_request: Request, context: Context) {
  try {
    await requireStudioAdmin("knowledge:manage");
    return adminOk(await listKnowledgeRevisions(z.uuid().parse((await context.params).id)));
  } catch (error) { return adminFailure(error); }
}
export async function PUT(request: Request, context: Context) {
  try {
    const actor = await studioAuthService.requireCapability(request, "knowledge:manage");
    const id = z.uuid().parse((await context.params).id);
    const { data, version } = z.strictObject({ data: z.unknown(), version: expectedVersion }).parse(await readAdminJson(request));
    return adminOk(await saveKnowledgeDocument(actor, data, { id, version }));
  } catch (error) { return adminFailure(error); }
}
export async function PATCH(request: Request, context: Context) {
  try {
    const actor = await studioAuthService.requireCapability(request, "knowledge:manage");
    const id = z.uuid().parse((await context.params).id);
    const { action, version } = z.strictObject({ action: z.enum(["enable", "disable", "delete", "retry"]), version: expectedVersion })
      .parse(await readAdminJson(request));
    return adminOk(await changeKnowledgeDocument(actor, id, version, action));
  } catch (error) { return adminFailure(error); }
}
