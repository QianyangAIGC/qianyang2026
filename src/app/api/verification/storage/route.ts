import { requireVerificationAccess } from "@/server/verification/access";
import { verifyStorage } from "@/server/verification/storage";
import { privateHeaders, verificationFailure } from "@/server/verification/response";
export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    requireVerificationAccess(request);
    return Response.json(await verifyStorage(), { headers: privateHeaders });
  } catch (error) { return verificationFailure(error); }
}
