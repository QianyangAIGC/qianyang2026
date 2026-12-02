import { z } from "zod";
import { requireSession } from "@/server/auth/session";
import { errorResponse } from "@/server/errors";
import { publishLesson } from "@/server/teacher/teaching";
const schema = z.object({
  classIds: z.array(z.string().uuid()).min(1).max(50),
  idempotencyKey: z.string().uuid(),
});
export async function POST(r: Request, c: { params: Promise<{ id: string }> }) {
  try {
    const u = await requireSession("teacher");
    const i = schema.parse(await r.json());
    return Response.json({
      results: await publishLesson(
        u.authUserId,
        (await c.params).id,
        i.classIds,
        i.idempotencyKey,
      ),
    });
  } catch (e) {
    return errorResponse(e);
  }
}
