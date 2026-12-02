import { z } from "zod";
import { chatResponse } from "@/server/studio/ai/chat-response";
import { studioAuthService } from "@/server/studio/admin/auth";
import { adminFailure, adminOk, readAdminJson } from "@/server/studio/admin/http";
import { aiGateway } from "@/server/studio/ai/gateway";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const actor = await studioAuthService.requireCapability(request, "ai:configure");
    return adminOk(await aiGateway.readSession(actor, z.uuid().parse(new URL(request.url).searchParams.get("sessionId"))));
  } catch (error) { return adminFailure(error); }
}

export async function DELETE(request: Request) {
  try {
    const actor = await studioAuthService.requireCapability(request, "ai:configure");
    return adminOk(await aiGateway.stopChat(actor, z.uuid().parse(new URL(request.url).searchParams.get("requestId"))));
  } catch (error) { return adminFailure(error); }
}

export async function POST(request: Request) {
  try {
    const actor = await studioAuthService.requireCapability(request, "ai:configure");
    const task = await aiGateway.beginChat(actor, await readAdminJson(request, 16_384));
    return await chatResponse(request, task);
  } catch (error) { return adminFailure(error); }
}
