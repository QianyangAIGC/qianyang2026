import { z } from "zod";
import { requireSession } from "@/server/auth/session";
import { updateLessonTitle } from "@/server/teacher/courseware";
import { errorResponse } from "@/server/errors";

const schema = z.object({ title: z.string().trim().min(1).max(200) });

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const teacher = await requireSession("teacher");
    const { id } = await context.params;
    const { title } = schema.parse(await request.json());
    return Response.json({
      lesson: await updateLessonTitle(teacher.authUserId, id, title),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
