import { z } from "zod";
import { requireSession } from "@/server/auth/session";
import { errorResponse } from "@/server/errors";
import { createLesson } from "@/server/teacher/teaching";
const schema = z.object({
  courseId: z.string().uuid(),
  title: z.string().min(1).max(200),
});
export async function POST(r: Request) {
  try {
    const u = await requireSession("teacher");
    const i = schema.parse(await r.json());
    return Response.json(
      await createLesson(u.authUserId, i.courseId, i.title),
      { status: 201 },
    );
  } catch (e) {
    return errorResponse(e);
  }
}
