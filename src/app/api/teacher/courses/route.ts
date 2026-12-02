import { z } from "zod";
import { requireSession } from "@/server/auth/session";
import { errorResponse } from "@/server/errors";
import { createCourse } from "@/server/teacher/teaching";
const schema = z.object({ title: z.string().min(1).max(200) });
export async function POST(r: Request) {
  try {
    const u = await requireSession("teacher");
    return Response.json(
      await createCourse(u.authUserId, schema.parse(await r.json()).title),
      { status: 201 },
    );
  } catch (e) {
    return errorResponse(e);
  }
}
