import { studioAuthService } from "@/server/studio/admin/auth";
import { z } from "zod";
import { assetMaximumBytes, assetPartBytes } from "@/features/assets/contracts";
import { readAssetPart } from "@/server/studio/assets/http";
import { writePart } from "@/server/studio/assets/service";
import { adminFailure, adminOk } from "@/server/studio/admin/http";

export async function PUT(request: Request, context: RouteContext<"/api/v1/admin/assets/[id]/parts/[part]">) {
  try {
    const actor = await studioAuthService.requireCapability(request, "assets:manage");
    const { id, part } = await context.params;
    const number = z.coerce.number().int().min(1).max(Math.ceil(assetMaximumBytes / assetPartBytes)).parse(part);
    await writePart(z.uuid().parse(id), number, await readAssetPart(request, assetPartBytes), actor);
    return adminOk({ received: number });
  } catch (error) { return adminFailure(error); }
}
