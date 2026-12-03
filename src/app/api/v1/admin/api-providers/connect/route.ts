import { studioAuthService } from "@/server/studio/admin/auth";
import { adminFailure, adminOk, readAdminJson } from "@/server/studio/admin/http";
import { aiGateway } from "@/server/studio/ai/gateway";

export async function POST(request: Request) {
  try {
    const actor = await studioAuthService.requireCapability(request, "ai:configure");
    const input = z.union([providerInput, z.strictObject({
      config: providerInput, apiKey: providerApiKey.optional(), providerId: z.uuid().optional(),
    })]).parse(await readAdminJson(request));
    if ("config" in input) {
      return adminOk(await aiGateway.testConnection(actor, input.config, request.signal, input));
    }
    return adminOk(await aiGateway.testConnection(actor, input, request.signal));
  } catch (error) { return adminFailure(error); }
}
import { z } from "zod";
import { providerApiKey, providerInput } from "@/features/ai-gateway/contracts";
