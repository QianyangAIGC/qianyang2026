import { requireSession } from "@/server/auth/session";
import { errorResponse } from "@/server/errors";
export async function GET() {
  try {
    return Response.json({
      user: await requireSession(undefined, {
        allowPasswordChangeRequired: true,
      }),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
