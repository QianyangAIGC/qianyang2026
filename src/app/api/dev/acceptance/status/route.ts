export async function GET() {
  if (process.env.NODE_ENV !== "development") return new Response(null, { status: 404 });
  const { acceptanceStatus } = await import("@/server/dev/acceptance");
  return Response.json(await acceptanceStatus());
}
