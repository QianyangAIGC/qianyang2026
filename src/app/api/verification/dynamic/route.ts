import { randomUUID } from "node:crypto";
import { verificationEnabled } from "@/server/verification/access";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  if (!verificationEnabled()) return Response.json({ error: "NOT_FOUND" }, { status: 404, headers: { "Cache-Control": "no-store" } });
  return Response.json({ requestId: randomUUID(), generatedAt: new Date().toISOString(), mode: "request-time" }, {
    headers: { "Cache-Control": "no-store" },
  });
}
