import { z } from "zod";
import { requireVerificationAccess } from "@/server/verification/access";
import { verificationFailure } from "@/server/verification/response";
import { createVerificationStream } from "@/server/verification/sse";
import { verificationLimits } from "@/config/verification";
import { VerificationError } from "@/lib/verification-error";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request) {
  try {
    requireVerificationAccess(request);
    const result = z.coerce.number().int().min(verificationLimits.minimumSseSeconds).max(verificationLimits.maximumSseSeconds).safeParse(new URL(request.url).searchParams.get("seconds") ?? 3);
    if (!result.success) throw new VerificationError("INVALID_DURATION", 400);
    return new Response(createVerificationStream(request.signal, result.data), {
      headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-store, no-transform", "X-Accel-Buffering": "no", "X-Content-Type-Options": "nosniff" },
    });
  } catch (error) { return verificationFailure(error); }
}
