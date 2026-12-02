import { z } from "zod";
import { requireSession } from "@/server/auth/session";
import { disableTeacher, resetTeacherPassword } from "@/server/admin/accounts";
import { errorResponse } from "@/server/errors";
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("disable") }),
  z.object({
    action: z.literal("reset_password"),
    newPassword: z
      .string()
      .min(12)
      .max(128)
      .regex(/[a-z]/)
      .regex(/[A-Z]/)
      .regex(/[0-9]/),
  }),
]);
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const admin = await requireSession("admin");
    const { id } = await context.params;
    const input = schema.parse(await request.json());
    if (input.action === "disable") {
      await disableTeacher(admin.authUserId, id);
      return Response.json({ ok: true });
    }
    await resetTeacherPassword(admin.authUserId, id, input.newPassword);
    return Response.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
