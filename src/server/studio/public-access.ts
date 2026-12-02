import "server-only";
import { createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { lt, sql } from "drizzle-orm";
import { getStudioDatabase } from "@/db/studio/client";
import { publicRequestLimits } from "@/db/studio/schema";
import { runtimeConfig } from "@/server/platform/runtime";
import { AppError } from "@/server/errors";

export type VisitorActor = { visitorHash: string; requestId: string };
const sign = (pepper: string, value: string) => createHmac("sha256", pepper).update(value).digest("hex");

export async function publicVisitor(request: Request): Promise<VisitorActor> {
  const configured = process.env.STUDIO_PUBLIC_ORIGIN || process.env.STUDIO_ADMIN_ORIGIN;
  const pepper = process.env.STUDIO_SESSION_PEPPER;
  let origin: URL | undefined;
  try { if (configured) origin = new URL(configured); } catch { /* handled below */ }
  const secure = origin?.protocol === "https:";
  const local = ["test", "local"].includes(runtimeConfig().environment) && origin?.protocol === "http:" &&
    ["127.0.0.1", "localhost", "[::1]"].includes(origin.hostname);
  if (!origin || origin.href !== `${origin.origin}/` || !pepper || pepper.length < 32 || (!secure && !local)) {
    throw new AppError("PUBLIC_CONFIG", 503, "访客服务尚未配置。");
  }
  if (request.headers.get("origin") !== origin.origin) throw new AppError("ORIGIN_FORBIDDEN", 403, "请求来源不匹配。");
  const store = await cookies();
  const name = secure ? "__Host-studio_visitor" : "studio_visitor";
  const [value, signature] = store.get(name)?.value.split(".") ?? [];
  const valid = /^[a-f0-9]{64}$/.test(value ?? "") && /^[a-f0-9]{64}$/.test(signature ?? "") &&
    timingSafeEqual(Buffer.from(signature, "hex"), Buffer.from(sign(pepper, `visitor:${value}`), "hex"));
  const token = valid ? value : randomBytes(32).toString("hex");
  if (!valid) store.set(name, `${token}.${sign(pepper, `visitor:${token}`)}`, { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: 86_400 });
  return { visitorHash: sign(pepper, `browser:${token}`), requestId: randomUUID() };
}

export async function limitPublic(actor: VisitorActor, purpose: "assistant" | "lead" | "summary") {
  const now = Date.now();
  const minute = new Date(Math.floor(now / 60_000) * 60_000);
  const day = new Date(Math.floor(now / 86_400_000) * 86_400_000);
  await getStudioDatabase().transaction(async (tx) => {
    const quotas = purpose === "lead" ? [3, 30, 200] : purpose === "summary" ? [6, 20, 300] : [25, 60, 500];
    const limits = [
      { key: `${purpose}:visitor:${actor.visitorHash}`, bucket: day, max: quotas[0] },
      { key: `${purpose}:minute`, bucket: minute, max: quotas[1] },
      { key: `${purpose}:day`, bucket: day, max: quotas[2] },
    ];
    for (const { key, bucket, max } of limits) {
      const [row] = await tx.insert(publicRequestLimits).values({ key, bucket }).onConflictDoUpdate({
        target: [publicRequestLimits.key, publicRequestLimits.bucket], set: { attempts: sql`${publicRequestLimits.attempts} + 1` },
        setWhere: lt(publicRequestLimits.attempts, max),
      }).returning({ attempts: publicRequestLimits.attempts });
      if (!row) throw new AppError("PUBLIC_RATE_LIMIT", 429, "请求次数已达上限，请稍后再试。");
    }
  });
}
