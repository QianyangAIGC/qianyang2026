import { z } from "zod";
import { requireStudioAdmin } from "@/server/studio/admin/auth";
import { assetKinds } from "@/features/assets/contracts";
import { pickAssets } from "@/server/studio/assets/service";
import { adminFailure, adminOk } from "@/server/studio/admin/http";

export async function GET(request: Request) {
  try {
    const query = z.object({
      q: z.string().trim().max(100).default(""),
      kind: z.enum(["all", "attachment", "hero", ...assetKinds]).default("image"),
      visibility: z.enum(["public", "private"]).optional(),
      scope: z.enum(["site", "knowledge"]).optional(),
    }).parse(Object.fromEntries(new URL(request.url).searchParams));
    if (query.scope === "knowledge") {
      await requireStudioAdmin("knowledge:manage");
      return adminOk(await pickAssets(query.q, "document", "private"));
    }
    await requireStudioAdmin(query.scope === "site" ? "site:manage" : "content:write");
    return adminOk(await pickAssets(query.q, query.kind === "all" ? undefined : query.kind,
      query.scope === "site" ? "public" : query.visibility));
  } catch (error) { return adminFailure(error); }
}
