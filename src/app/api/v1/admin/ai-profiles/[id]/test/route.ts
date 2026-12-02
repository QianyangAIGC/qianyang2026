import { z } from "zod";
import { pagePath } from "@/features/ai-profiles/contracts";
import { adminFailure, adminOk, readAdminJson } from "@/server/studio/admin/http";
import { studioAuthService } from "@/server/studio/admin/auth";
import { beginProfilePreview } from "@/server/studio/ai/gateway";

export const runtime = "nodejs";

export async function POST(request: Request, context: RouteContext<"/api/v1/admin/ai-profiles/[id]/test">) {
  try {
    const actor = await studioAuthService.requireCapability(request, "ai:configure");
    const id = z.uuid().parse((await context.params).id);
    const { versionId, ...input } = z.strictObject({ versionId: z.uuid(), message: z.string().trim().min(1).max(2000), pagePath: pagePath.optional() })
      .parse(await readAdminJson(request, 16_384));
    const task = await beginProfilePreview(actor, id, versionId, input);
    return adminOk(await task.generate(request.signal, () => undefined));
  } catch (error) { return adminFailure(error); }
}
