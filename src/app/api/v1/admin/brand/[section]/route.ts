import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireStudioAdmin, studioAuthService } from "@/server/studio/admin/auth";
import { adminFailure, adminOk, readAdminJson } from "@/server/studio/admin/http";
import { readBrandSettings, saveBrandSettings } from "@/server/studio/brand-settings";
import { readCompany, saveCompany } from "@/server/studio/company-content";

const sections = z.enum(["company", "settings"]);
type Context = RouteContext<"/api/v1/admin/brand/[section]">;

export async function GET(_request: Request, context: Context) {
  try {
    await requireStudioAdmin("site:manage");
    const section = sections.parse((await context.params).section);
    return adminOk(section === "company" ? await readCompany() : await readBrandSettings());
  } catch (error) { return adminFailure(error); }
}

export async function PUT(request: Request, context: Context) {
  try {
    const actor = await studioAuthService.requireCapability(request, "site:manage");
    const section = sections.parse((await context.params).section);
    const payload = await readAdminJson(request, 256 * 1024);
    const result = section === "company" ? await saveCompany(actor, payload) : await saveBrandSettings(actor, payload);
    revalidatePath("/");
    revalidatePath("/about");
    revalidatePath("/contact");
    return adminOk(result);
  } catch (error) { return adminFailure(error); }
}
