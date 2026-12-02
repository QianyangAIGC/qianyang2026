import { z } from "zod";
import { requireSession } from "@/server/auth/session";
import { errorResponse } from "@/server/errors";
import { getCourseware, saveCourseware } from "@/server/teacher/courseware";
const schema = z.object({
  expectedVersion: z.number().int().positive(),
  document: z.unknown(),
});
type C = { params: Promise<{ id: string }> };
export async function GET(_: Request, c: C) {
  try {
    const u = await requireSession("teacher");
    return Response.json(
      await getCourseware(u.authUserId, (await c.params).id),
    );
  } catch (e) {
    return errorResponse(e);
  }
}
export async function PUT(r: Request, c: C) {
  try {
    const u = await requireSession("teacher");
    const i = schema.parse(await r.json());
    return Response.json(
      await saveCourseware(
        u.authUserId,
        (await c.params).id,
        i.expectedVersion,
        i.document,
      ),
    );
  } catch (e) {
    return errorResponse(e);
  }
}
