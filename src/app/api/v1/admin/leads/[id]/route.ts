import { z } from "zod";
import { leadStatuses } from "@/features/leads/contracts";
import { adminFailure, adminOk, readAdminJson } from "@/server/studio/admin/http";
import { studioAuthService } from "@/server/studio/admin/auth";
import { changeLead } from "@/server/studio/leads";

export async function PATCH(request: Request, context: RouteContext<"/api/v1/admin/leads/[id]">) {
  try {
    const actor = await studioAuthService.requireCapability(request, "leads:read");
    const { status, expectedAt } = z.strictObject({ status: z.enum(leadStatuses), expectedAt: z.iso.datetime() }).parse(await readAdminJson(request, 1000));
    return adminOk(await changeLead(actor, z.uuid().parse((await context.params).id), status, new Date(expectedAt)));
  } catch (error) { return adminFailure(error); }
}
