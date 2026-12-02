import { z } from "zod";
import { requireSession } from "@/server/auth/session";
import { assignClassStaff } from "@/server/admin/classes";
import { errorResponse } from "@/server/errors";
const schema = z.object({
  leadTeacherId: z.string().uuid(),
  assistantIds: z.array(z.string().uuid()).max(20).default([]),
});
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const admin = await requireSession("admin");
    const { id } = await context.params;
    const input = schema.parse(await request.json());
    await assignClassStaff(
      admin.authUserId,
      id,
      input.leadTeacherId,
      input.assistantIds,
    );
    return Response.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
