import { z } from "zod";
import { requireStudioAdmin } from "@/server/studio/admin/auth";
import { adminFailure } from "@/server/studio/admin/http";
import { serveAsset } from "@/server/studio/assets/http";
import { getKnowledgeSource } from "@/server/studio/knowledge/service";

export async function GET(request: Request, context: RouteContext<"/api/v1/admin/knowledge/documents/[id]/source">) {
  try {
    await requireStudioAdmin("knowledge:manage");
    const url = new URL(request.url);
    const version = z.coerce.number().int().positive().parse(url.searchParams.get("version"));
    url.searchParams.set("download", "1");
    const id = await getKnowledgeSource(z.uuid().parse((await context.params).id), version);
    return await serveAsset(new Request(url, { headers: request.headers }), id, false);
  } catch (error) { return adminFailure(error); }
}
