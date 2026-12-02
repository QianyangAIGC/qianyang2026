import { requireStudioAdmin } from "@/server/studio/admin/auth";
import { adminFailure, adminOk } from "@/server/studio/admin/http";

export async function GET() {
  try {
    const { userId, displayName, roles, capabilities } = await requireStudioAdmin();
    return adminOk({ userId, displayName, roles, capabilities });
  } catch (error) { return adminFailure(error); }
}
