import { adminFailure, adminOk, readAdminJson } from "@/server/studio/admin/http";
import { publicVisitor } from "@/server/studio/public-access";
import { submitLead } from "@/server/studio/leads";

export async function POST(request: Request) {
  try {
    const actor = await publicVisitor(request);
    return adminOk(await submitLead(actor, await readAdminJson(request, 14_000)), 201);
  } catch (error) { return adminFailure(error); }
}
