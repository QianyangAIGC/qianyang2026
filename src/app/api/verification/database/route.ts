import { requireVerificationAccess } from "@/server/verification/access";
import { verifyDatabase } from "@/server/verification/database";
import { privateHeaders, verificationFailure } from "@/server/verification/response";
export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    requireVerificationAccess(request);
    return Response.json(await verifyDatabase(), { headers: privateHeaders });
  } catch (error) { return verificationFailure(error); }
}
