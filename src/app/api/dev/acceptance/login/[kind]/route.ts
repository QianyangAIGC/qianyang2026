export async function POST(
  request: Request,
  context: { params: Promise<{ kind: string }> },
) {
  if (process.env.NODE_ENV !== "development") return new Response(null, { status: 404 });
  const url = new URL(request.url);
  const origin = request.headers.get("origin");
  if (
    (url.hostname !== "localhost" && url.hostname !== "127.0.0.1") ||
    (origin !== "http://localhost:3000" && origin !== "http://127.0.0.1:3000")
  ) {
    return new Response(null, { status: 403 });
  }
  const { kind } = await context.params;
  if (kind !== "admin" && kind !== "teacher-a" && kind !== "teacher-b") {
    return new Response(null, { status: 404 });
  }
  try {
    const { loginAcceptanceAccount } = await import("@/server/dev/acceptance");
    await loginAcceptanceAccount(kind);
    return Response.redirect(new URL(kind === "admin" ? "/teaching/admin" : "/teacher", request.url), 303);
  } catch {
    return Response.redirect(new URL("/dev/acceptance?error=account-not-ready", request.url), 303);
  }
}
