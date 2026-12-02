import { z } from "zod";
import { requireSession } from "@/server/auth/session";
import { errorResponse } from "@/server/errors";
import { rollbackPublication } from "@/server/teacher/teaching";
const schema = z.object({ idempotencyKey: z.string().uuid() });
export async function POST(r: Request, c: { params: Promise<{ id: string }> }) {
  try {
    const u = await requireSession("teacher");
    return Response.json(
      await rollbackPublication(
        u.authUserId,
        (await c.params).id,
        schema.parse(await r.json()).idempotencyKey,
      ),
    );
  } catch (e) {
    return errorResponse(e);
  }
}
