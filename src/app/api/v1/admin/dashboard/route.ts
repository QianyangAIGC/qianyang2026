import { requireStudioAdmin } from "@/server/studio/admin/auth";
import { readAdminDashboard } from "@/server/studio/admin/data";
import { adminFailure, adminOk } from "@/server/studio/admin/http";

export async function GET() {
  try {
    await requireStudioAdmin();
    return adminOk(await readAdminDashboard());
  } catch (error) { return adminFailure(error); }
}
