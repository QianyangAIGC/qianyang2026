export async function POST(request: Request) {
  if (process.env.NODE_ENV !== "development") return new Response(null, { status: 404 });
  const url = new URL(request.url);
  const localHost = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  const origin = request.headers.get("origin");
  const browserAllowed = origin === "http://localhost:3000" || origin === "http://127.0.0.1:3000";
  const cliAllowed = request.headers.get("x-dev-acceptance") === "local-cli";
  if (!localHost || (!browserAllowed && !cliAllowed)) return Response.json({ error: { message: "仅允许本机开发环境重置" } }, { status: 403 });
  try {
    const { resetAcceptanceData } = await import("@/server/dev/acceptance");
    return Response.json({ result: await resetAcceptanceData() });
  } catch (error) {
    const message = error instanceof Error && error.message === "SERVER_NOT_CONFIGURED" ? "测试数据库尚未配置" : "验收数据重置失败，请检查测试数据库与迁移状态";
    return Response.json({ error: { message } }, { status: 503 });
  }
}
