import { requireVerificationAccess } from "@/server/verification/access";
import { privateHeaders, verificationFailure } from "@/server/verification/response";
import { VerificationError } from "@/lib/verification-error";
export const runtime = "nodejs";

export function GET(request: Request) {
  try {
    requireVerificationAccess(request);
    if (!process.env.STUDIO_ENV_SENTINEL?.trim()) throw new VerificationError("ENVIRONMENT_MARKER_NOT_CONFIGURED", 503);
    return Response.json({ status: "passed", serverMarkerPresent: true }, { headers: privateHeaders });
  } catch (error) { return verificationFailure(error); }
}
