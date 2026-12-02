import { adminFailure } from "@/server/studio/admin/http";
import { publicServices } from "@/server/studio/capabilities";

export async function GET() {
  try {
    return Response.json({ data: await publicServices() }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return adminFailure(error); }
}
