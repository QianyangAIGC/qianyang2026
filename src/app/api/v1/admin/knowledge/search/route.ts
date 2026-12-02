import { knowledgeSearchInput } from "@/features/knowledge/contracts";
import { studioAuthService } from "@/server/studio/admin/auth";
import { adminFailure, adminOk, readAdminJson } from "@/server/studio/admin/http";
import { knowledgeAdapter, readActiveKnowledgeProfile } from "@/server/studio/knowledge/adapter";

export async function POST(request: Request) {
  try {
    const actor = await studioAuthService.requireCapability(request, "knowledge:manage");
    const { query, scope, baseId, profileKey } = knowledgeSearchInput.parse(await readAdminJson(request, 4096));
    const profile = profileKey ? await readActiveKnowledgeProfile(profileKey) : undefined;
    return adminOk(await knowledgeAdapter.search({ query, scope: scope === "public" ? { type: "public" } : { type: "internal", userId: actor.userId },
      baseId, profileVersionId: profile?.id, limit: 8, signal: request.signal }));
  } catch (error) { return adminFailure(error); }
}
