import { revokeCurrentSession } from "@/server/auth/session";
import { errorResponse } from "@/server/errors";
export async function POST() {
  try {
    await revokeCurrentSession();
    return Response.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
