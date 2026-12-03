import { z } from "zod";
import { providerApiKey } from "@/features/ai-gateway/contracts";
import { requireStudioAdmin, studioAuthService } from "@/server/studio/admin/auth";
import { adminFailure, adminOk, readAdminJson } from "@/server/studio/admin/http";
import { listProviders, saveProvider } from "@/server/studio/ai/providers";

export async function GET() {
  try { await requireStudioAdmin("ai:configure"); return adminOk(await listProviders()); }
  catch (error) { return adminFailure(error); }
}

export async function POST(request: Request) {
  try {
    const actor = await studioAuthService.requireCapability(request, "ai:configure");
    const body = z.strictObject({ config: z.unknown(), proof: z.string().max(100), apiKey: providerApiKey.optional() }).parse(await readAdminJson(request));
    return adminOk(await saveProvider(actor, body.config, body.proof, undefined, body.apiKey), 201);
  } catch (error) { return adminFailure(error); }
}
