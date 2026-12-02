import { z } from "zod";
import { login } from "@/server/auth/login";
import { errorResponse } from "@/server/errors";

const schema = z.object({
  username: z.string().min(1).max(64),
  password: z.string().min(8).max(256),
});
export async function POST(request: Request) {
  try {
    const input = schema.parse(await request.json());
    await login(
      input.username,
      input.password,
      request.headers.get("x-forwarded-for")?.split(",")[0],
    );
    return Response.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
