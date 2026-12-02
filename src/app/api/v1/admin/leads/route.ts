import { z } from "zod";
import { leadStatuses } from "@/features/leads/contracts";
import { adminFailure, adminOk } from "@/server/studio/admin/http";
import { studioAuthService } from "@/server/studio/admin/auth";
import { listLeads } from "@/server/studio/leads";

export async function GET(request: Request) {
  try {
    await studioAuthService.requireCapability(request, "leads:read");
    const query = new URL(request.url).searchParams;
    const status = z.enum(leadStatuses).optional().parse(query.get("status") || undefined);
    const page = z.coerce.number().int().min(1).max(500).parse(query.get("page") ?? "1");
    return adminOk(await listLeads(status, page));
  } catch (error) { return adminFailure(error); }
}
