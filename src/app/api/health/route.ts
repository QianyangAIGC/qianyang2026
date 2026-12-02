export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Liveness only. A successful response does not claim database/storage readiness. */
export function GET() {
  return Response.json({ status: "ok", service: "aigc-studio", checkedAt: new Date().toISOString() }, {
    headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}
