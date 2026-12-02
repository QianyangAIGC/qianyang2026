export async function GET(request: Request, context: { params: Promise<{ kind: string }> }) {
  if (process.env.NODE_ENV !== "development") return new Response(null, { status: 404 });
  const { kind } = await context.params;
  if (kind !== "basic" && kind !== "advanced") return new Response(null, { status: 404 });
  try {
    const { studentUrl } = await import("@/server/dev/acceptance");
    return Response.redirect(await studentUrl(kind, new URL(request.url).origin), 307);
  } catch {
    return Response.redirect(new URL("/dev/acceptance?error=student-token-not-ready", request.url), 307);
  }
}
