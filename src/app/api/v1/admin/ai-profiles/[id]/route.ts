import { z } from "zod";
import { adminFailure, adminOk, readAdminJson } from "@/server/studio/admin/http";
import { studioAuthService } from "@/server/studio/admin/auth";
import { changeProfile, getProfile, saveProfileDraft } from "@/server/studio/ai/profiles";

type Context = RouteContext<"/api/v1/admin/ai-profiles/[id]">;
const idFrom = async (context: Context) => z.uuid().parse((await context.params).id);

export async function GET(request: Request, context: Context) {
  try {
    await studioAuthService.requireCapability(request, "ai:configure");
    return adminOk(await getProfile(await idFrom(context)));
  } catch (error) { return adminFailure(error); }
}

export async function PUT(request: Request, context: Context) {
  try {
    const actor = await studioAuthService.requireCapability(request, "ai:configure");
    const { expectedLatest, draft } = z.strictObject({ expectedLatest: z.number().int().nonnegative(), draft: z.unknown() })
      .parse(await readAdminJson(request, 96_000));
    return adminOk(await saveProfileDraft(actor, await idFrom(context), expectedLatest, draft));
  } catch (error) { return adminFailure(error); }
}

export async function PATCH(request: Request, context: Context) {
  try {
    const actor = await studioAuthService.requireCapability(request, "ai:configure");
    return adminOk(await changeProfile(actor, await idFrom(context), await readAdminJson(request)));
  } catch (error) { return adminFailure(error); }
}
