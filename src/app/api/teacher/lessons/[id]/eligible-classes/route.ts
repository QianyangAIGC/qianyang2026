import { requireSession } from "@/server/auth/session";
import { errorResponse } from "@/server/errors";
import { listEligibleClassesForLesson } from "@/server/teacher/teaching";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const teacher = await requireSession("teacher");
    return Response.json(
      await listEligibleClassesForLesson(
        teacher.authUserId,
        (await context.params).id,
      ),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
