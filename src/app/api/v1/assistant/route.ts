import { z } from "zod";
import { chatInput } from "@/features/ai-gateway/contracts";
import { adminFailure, adminOk, readAdminJson } from "@/server/studio/admin/http";
import { requireStudioAdmin } from "@/server/studio/admin/auth";
import { AppError } from "@/server/errors";
import { beginPublicChat, stopGatewayChat } from "@/server/studio/ai/gateway";
import { chatResponse } from "@/server/studio/ai/chat-response";
import { publicAdvisorModes, relatedAdvisorCases } from "@/server/studio/ai/public-advisor";
import { limitPublic, publicVisitor } from "@/server/studio/public-access";

export const runtime = "nodejs";

export async function GET() {
  try {
    const [modes, canTest] = await Promise.all([
      publicAdvisorModes(),
      requireStudioAdmin("ai:configure").then(() => true, (error: unknown) => {
        if (error instanceof AppError && (error.status === 401 || error.status === 403)) return false;
        throw error;
      }),
    ]);
    return adminOk({ modes, canTest });
  } catch (error) { return adminFailure(error); }
}

export async function POST(request: Request) {
  try {
    const actor = await publicVisitor(request);
    const input = chatInput.parse(await readAdminJson(request, 12_000));
    await limitPublic(actor, "assistant");
    const cases = await relatedAdvisorCases(input.message, input.pagePath);
    return await chatResponse(request, await beginPublicChat(actor, input), cases);
  } catch (error) { return adminFailure(error); }
}

export async function DELETE(request: Request) {
  try {
    const actor = await publicVisitor(request);
    const id = z.uuid().parse(new URL(request.url).searchParams.get("requestId"));
    return adminOk(await stopGatewayChat(actor, id));
  } catch (error) { return adminFailure(error); }
}
