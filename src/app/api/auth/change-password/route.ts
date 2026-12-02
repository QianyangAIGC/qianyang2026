import { z } from "zod";
import { requireSession, revokeCurrentSession } from "@/server/auth/session";
import { serviceClient } from "@/server/supabase";
import { AppError, errorResponse } from "@/server/errors";
import { audit } from "@/server/audit";

const schema = z.object({
  newPassword: z
    .string()
    .min(12)
    .max(128)
    .regex(/[a-z]/)
    .regex(/[A-Z]/)
    .regex(/[0-9]/),
});
export async function POST(request: Request) {
  try {
    const user = await requireSession(undefined, {
      allowPasswordChangeRequired: true,
    });
    const { newPassword } = schema.parse(await request.json());
    const db = serviceClient();
    const { error } = await db.auth.admin.updateUserById(user.authUserId, {
      password: newPassword,
    });
    if (error)
      throw new AppError("PASSWORD_CHANGE_FAILED", 400, "密码修改失败");
    const { error: stateError } = await db.rpc("complete_password_change", {
      actor_id: user.authUserId,
    });
    if (stateError)
      throw new AppError("PASSWORD_CHANGE_FAILED", 500, "密码状态更新失败");
    await audit(user.authUserId, "auth.password_change", "success");
    await revokeCurrentSession();
    return Response.json({ ok: true, reauthenticate: true });
  } catch (error) {
    return errorResponse(error);
  }
}
