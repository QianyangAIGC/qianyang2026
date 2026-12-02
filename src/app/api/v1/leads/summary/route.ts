import { briefInput } from "@/features/leads/contracts";
import { AppError } from "@/server/errors";
import { adminFailure, adminOk, readAdminJson } from "@/server/studio/admin/http";
import { publicAdvisorModes } from "@/server/studio/ai/public-advisor";
import { beginPublicBrief } from "@/server/studio/ai/gateway";
import { limitPublic, publicVisitor } from "@/server/studio/public-access";

export async function POST(request: Request) {
  try {
    const actor = await publicVisitor(request);
    const input = briefInput.parse(await readAdminJson(request, 9000));
    const mode = (await publicAdvisorModes()).find((item) => item.key === "requirements-analysis");
    if (!mode) throw new AppError("LEAD_SUMMARY_UNAVAILABLE", 503, "项目需求分析范式尚未公开发布，可直接填写并提交。");
    await limitPublic(actor, "summary");
    const message = [
      "请根据访客简报整理目标、范围和待确认事项。控制在 200 字以内。",
      `项目：${input.projectType}；预算区间：${input.budget}；预计交付：${input.deliveryDate || "待讨论"}`,
      `需求描述：${input.requirement}`,
    ].join("\n");
    const task = await beginPublicBrief(actor, { profileKey: mode.key, message, pagePath: "/contact" });
    return adminOk({ summary: (await task.generate(request.signal, () => undefined)).text.slice(0, 1500) });
  } catch (error) { return adminFailure(error); }
}
