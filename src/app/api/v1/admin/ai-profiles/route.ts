import { adminFailure, adminOk, readAdminJson } from "@/server/studio/admin/http";
import { studioAuthService } from "@/server/studio/admin/auth";
import { createProfile, profileWorkspace } from "@/server/studio/ai/profiles";

export async function GET(request: Request) {
  try {
    const actor = await studioAuthService.requireCapability(request, "ai:configure");
    return adminOk(await profileWorkspace(actor));
  } catch (error) { return adminFailure(error); }
}

export async function POST(request: Request) {
  try {
    const actor = await studioAuthService.requireCapability(request, "ai:configure");
    return adminOk(await createProfile(actor, await readAdminJson(request, 96_000)), 201);
  } catch (error) { return adminFailure(error); }
}
