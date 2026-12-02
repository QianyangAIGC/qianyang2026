import { revalidatePath } from "next/cache";
import { z } from "zod";
import { capabilityKind, capabilityVersion } from "@/features/capabilities/contracts";
import { adminFailure, adminOk, readAdminJson } from "@/server/studio/admin/http";
import { requireStudioAdmin, studioAuthService } from "@/server/studio/admin/auth";
import { getAdminCapability, saveCapability, transitionCapability } from "@/server/studio/capabilities";

type Context = RouteContext<"/api/v1/admin/capabilities/[kind]/[id]">;
const params = z.object({ kind: capabilityKind, id: z.uuid() });

export async function GET(_request: Request, context: Context) {
  try {
    await requireStudioAdmin("content:read");
    const { kind, id } = params.parse(await context.params);
    return adminOk(await getAdminCapability(kind, id));
  } catch (error) { return adminFailure(error); }
}

export async function PUT(request: Request, context: Context) {
  try {
    const actor = await studioAuthService.requireCapability(request, "content:write");
    const { kind, id } = params.parse(await context.params);
    const { expectedVersion, data } = z.strictObject({ expectedVersion: capabilityVersion, data: z.unknown() })
      .parse(await readAdminJson(request, 512 * 1024));
    return adminOk(await saveCapability(actor, kind, data, id, expectedVersion));
  } catch (error) { return adminFailure(error); }
}

export async function PATCH(request: Request, context: Context) {
  try {
    const actor = await studioAuthService.requireCapability(request, "content:publish");
    const { kind, id } = params.parse(await context.params);
    const { expectedVersion, action } = z.strictObject({ expectedVersion: capabilityVersion, action: z.enum(["publish", "hide"]) })
      .parse(await readAdminJson(request));
    const result = await transitionCapability(actor, kind, id, expectedVersion, action);
    revalidatePath(`/${kind}`);
    if (kind === "services") revalidatePath("/services/[slug]", "page");
    if (kind === "technology") revalidatePath("/");
    return adminOk(result);
  } catch (error) { return adminFailure(error); }
}
