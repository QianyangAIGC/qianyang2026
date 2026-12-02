import { z } from "zod";
import { requireSession } from "@/server/auth/session";
import { createTeacher } from "@/server/admin/accounts";
import { errorResponse } from "@/server/errors";
import { serviceClient } from "@/server/supabase";
const schema = z.object({
  username: z
    .string()
    .min(3)
    .max(64)
    .regex(/^[\p{L}\p{N}_.-]+$/u),
  displayName: z.string().min(1).max(100),
  initialPassword: z
    .string()
    .min(12)
    .max(128)
    .regex(/[a-z]/)
    .regex(/[A-Z]/)
    .regex(/[0-9]/),
});
export async function POST(request: Request) {
  try {
    const admin = await requireSession("admin");
    const result = await createTeacher(
      admin.authUserId,
      schema.parse(await request.json()),
    );
    return Response.json(result, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
export async function GET() {
  try {
    await requireSession("admin");
    const { data, error } = await serviceClient()
      .from("profiles")
      .select(
        "auth_user_id,display_name,role,status,must_change_password,last_login_at,login_accounts(username)",
      )
      .order("created_at");
    if (error) throw error;
    return Response.json({ accounts: data ?? [] });
  } catch (error) {
    return errorResponse(error);
  }
}
