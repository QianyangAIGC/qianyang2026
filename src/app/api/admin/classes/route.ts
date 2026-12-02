import { z } from "zod";
import { requireSession } from "@/server/auth/session";
import { createClass, listClasses } from "@/server/admin/classes";
import { errorResponse } from "@/server/errors";
const schema = z.object({
  name: z.string().min(1).max(100),
  classTypeId: z.string().uuid().optional(),
});
export async function GET() {
  try {
    await requireSession("admin");
    return Response.json({ classes: await listClasses() });
  } catch (error) {
    return errorResponse(error);
  }
}
export async function POST(request: Request) {
  try {
    const admin = await requireSession("admin");
    return Response.json(
      await createClass(admin.authUserId, schema.parse(await request.json())),
      { status: 201 },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
