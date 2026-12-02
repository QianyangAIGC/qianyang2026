import { revalidatePath } from "next/cache";
import { z } from "zod";
import { expectedVersion } from "@/features/admin/contracts";
import { requireStudioAdmin, studioAuthService } from "@/server/studio/admin/auth";
import { adminFailure, adminOk, readAdminJson } from "@/server/studio/admin/http";
import { getAdminModel, transitionModel, writeModel } from "@/server/studio/showroom";

type Context = RouteContext<"/api/v1/admin/models/[id]">;

export async function GET(_request: Request, context: Context) {
  try {
    await requireStudioAdmin("content:read");
    return adminOk(await getAdminModel(z.uuid().parse((await context.params).id)));
  } catch (error) { return adminFailure(error); }
}

export async function PUT(request: Request, context: Context) {
  try {
    const actor = await studioAuthService.requireCapability(request, "content:write");
    const { data, version } = z.strictObject({ data: z.unknown(), version: expectedVersion }).parse(await readAdminJson(request, 128 * 1024));
    return adminOk(await writeModel(actor, data, z.uuid().parse((await context.params).id), version));
  } catch (error) { return adminFailure(error); }
}

export async function PATCH(request: Request, context: Context) {
  try {
    const actor = await studioAuthService.requireCapability(request, "content:publish");
    const { action, version } = z.strictObject({ action: z.enum(["publish", "hide"]), version: expectedVersion }).parse(await readAdminJson(request));
    const result = await transitionModel(actor, z.uuid().parse((await context.params).id), version, action);
    revalidatePath("/showroom");
    revalidatePath("/showroom/[slug]", "page");
    return adminOk(result);
  } catch (error) { return adminFailure(error); }
}
