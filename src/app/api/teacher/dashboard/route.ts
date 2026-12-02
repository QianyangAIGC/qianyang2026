import { requireSession } from "@/server/auth/session";
import { errorResponse } from "@/server/errors";
import { getDashboard } from "@/server/teacher/teaching";
export async function GET() {
  try {
    const u = await requireSession("teacher");
    return Response.json(await getDashboard(u.authUserId));
  } catch (e) {
    return errorResponse(e);
  }
}
