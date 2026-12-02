import "server-only";
import { randomUUID } from "node:crypto";
import { VerificationError } from "@/lib/verification-error";

export const privateHeaders = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };

export function verificationFailure(error: unknown) {
  // Never serialize Zod input, connection errors, SDK errors, paths or stack traces.
  const known = error instanceof VerificationError;
  return Response.json({ error: {
    code: known ? error.code : "VERIFICATION_FAILED",
    requestId: randomUUID(),
  } }, { status: known ? error.status : 503, headers: privateHeaders });
}
