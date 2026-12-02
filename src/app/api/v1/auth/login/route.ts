import { loginStudioAdmin } from "@/server/studio/admin/auth";
import { requireAdminOrigin } from "@/server/studio/admin/config";
import { adminFailure, adminOk, readAdminJson } from "@/server/studio/admin/http";

export async function POST(request: Request) {
  try {
    requireAdminOrigin(request);
    return adminOk(await loginStudioAdmin(request, await readAdminJson(request)));
  } catch (error) { return adminFailure(error); }
}
