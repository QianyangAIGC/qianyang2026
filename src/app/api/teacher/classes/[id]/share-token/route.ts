import { requireSession } from "@/server/auth/session";
import { errorResponse } from "@/server/errors";
import { createClassShareLink } from "@/server/teacher/teaching";
export async function POST(r: Request, c: { params: Promise<{ id: string }> }) {
  try {
    const u = await requireSession("teacher");
    const origin = new URL(r.url).origin;
    return Response.json(
      await createClassShareLink(u.authUserId, (await c.params).id, origin),
      {
        status: 201,
        headers: {
          "Cache-Control": "no-store",
          "Referrer-Policy": "no-referrer",
        },
      },
    );
  } catch (e) {
    return errorResponse(e);
  }
}
