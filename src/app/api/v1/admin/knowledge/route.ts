import { z } from "zod";
import { requireStudioAdmin, studioAuthService } from "@/server/studio/admin/auth";
import { adminFailure, adminOk, readAdminJson } from "@/server/studio/admin/http";
import { listKnowledge, saveKnowledgeBase } from "@/server/studio/knowledge/service";

export async function GET(request: Request) {
  try {
    await requireStudioAdmin("knowledge:manage");
    const id = z.uuid().optional().parse(new URL(request.url).searchParams.get("baseId") ?? undefined);
    return adminOk(await listKnowledge(id));
  } catch (error) { return adminFailure(error); }
}
export async function POST(request: Request) {
  try {
    const actor = await studioAuthService.requireCapability(request, "knowledge:manage");
    return adminOk(await saveKnowledgeBase(actor, await readAdminJson(request)), 201);
  } catch (error) { return adminFailure(error); }
}
