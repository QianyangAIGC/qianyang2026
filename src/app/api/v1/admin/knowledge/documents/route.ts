import { studioAuthService } from "@/server/studio/admin/auth";
import { adminFailure, adminOk, readAdminJson } from "@/server/studio/admin/http";
import { saveKnowledgeDocument } from "@/server/studio/knowledge/service";

export async function POST(request: Request) {
  try {
    const actor = await studioAuthService.requireCapability(request, "knowledge:manage");
    return adminOk(await saveKnowledgeDocument(actor, await readAdminJson(request)), 201);
  } catch (error) { return adminFailure(error); }
}
