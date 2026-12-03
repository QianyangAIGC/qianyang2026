import { z } from "zod";
import { expectedVersion } from "@/features/admin/contracts";
import { providerApiKey } from "@/features/ai-gateway/contracts";
import { studioAuthService } from "@/server/studio/admin/auth";
import { adminFailure, adminOk, readAdminJson } from "@/server/studio/admin/http";
import { changeProvider, saveProvider } from "@/server/studio/ai/providers";

type Context = RouteContext<"/api/v1/admin/api-providers/[id]">;

export async function PUT(request: Request, context: Context) {
  try {
    const actor = await studioAuthService.requireCapability(request, "ai:configure");
    const id = z.uuid().parse((await context.params).id);
    const { config, proof, version, apiKey } = z.strictObject({ config: z.unknown(), proof: z.string().max(100),
      version: expectedVersion, apiKey: providerApiKey.optional() })
      .parse(await readAdminJson(request));
    return adminOk(await saveProvider(actor, config, proof, { id, version }, apiKey));
  } catch (error) { return adminFailure(error); }
}

export async function PATCH(request: Request, context: Context) {
  try {
    const actor = await studioAuthService.requireCapability(request, "ai:configure");
    const id = z.uuid().parse((await context.params).id);
    const { action, version } = z.strictObject({ action: z.enum(["enable", "disable", "default"]), version: expectedVersion })
      .parse(await readAdminJson(request));
    return adminOk(await changeProvider(actor, id, version, action));
  } catch (error) { return adminFailure(error); }
}
