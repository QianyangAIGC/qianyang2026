import { requireSession } from "@/server/auth/session";
import { listTeacherClasses } from "@/server/teacher/classes";
import { errorResponse } from "@/server/errors";
export async function GET() {
  try {
    const teacher = await requireSession("teacher");
    return Response.json({
      classes: await listTeacherClasses(teacher.authUserId),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
