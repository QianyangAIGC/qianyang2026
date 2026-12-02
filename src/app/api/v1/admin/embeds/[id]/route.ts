import { studioAuthService } from "@/server/studio/admin/auth";
import { z } from "zod";
import { deleteEmbed } from "@/server/studio/assets/embed";
import { adminFailure, adminOk } from "@/server/studio/admin/http";

export async function DELETE(request: Request, context: RouteContext<"/api/v1/admin/embeds/[id]">) {
  try {
    const actor = await studioAuthService.requireCapability(request, "assets:manage");
    await deleteEmbed(z.uuid().parse((await context.params).id), actor);
    return adminOk({ deleted: true });
  } catch (error) { return adminFailure(error); }
}
