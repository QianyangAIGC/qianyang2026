import { z } from "zod";
import { errorResponse } from "@/server/errors";
import { getPublicClassContent } from "@/server/teacher/teaching";
const schema = z.object({ token: z.string().min(32).max(200) });
export async function POST(r: Request) {
  try {
    return Response.json(
      await getPublicClassContent(schema.parse(await r.json()).token),
      {
        headers: {
          "Cache-Control": "no-store",
          "Referrer-Policy": "no-referrer",
        },
      },
    );
  } catch (e) {
    return errorResponse(e);
  }
}
