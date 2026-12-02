import { logoutStudioAdmin } from "@/server/studio/admin/auth";
import { adminFailure, adminOk } from "@/server/studio/admin/http";

export async function POST(request: Request) {
  try {
    await logoutStudioAdmin(request);
    return adminOk({ signedOut: true });
  } catch (error) { return adminFailure(error); }
}
