import "server-only";
import { z } from "zod";
import { AppError } from "@/server/errors";
import { runtimeConfig } from "@/server/platform/runtime";

export const idleSeconds = 8 * 3600;
export const absoluteSeconds = 24 * 3600;
export const adminCookieNames = ["__Host-studio_session", "studio_session"] as const;

export function adminConfig() {
  const parsed = z.url().safeParse(process.env.STUDIO_ADMIN_ORIGIN);
  const pepper = process.env.STUDIO_SESSION_PEPPER;
  if (!parsed.success || !pepper || pepper.length < 32) throw new AppError("AUTH_CONFIG", 503, "后台身份配置尚未完成");
  const url = new URL(parsed.data);
  const secure = url.protocol === "https:";
  const loopback = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  const local = ["local", "test"].includes(runtimeConfig().environment);
  if (url.href !== `${url.origin}/` || (!secure && !(url.protocol === "http:" && local && loopback))) {
    throw new AppError("AUTH_CONFIG", 503, "后台访问地址配置无效");
  }
  return { origin: url.origin, pepper, secure, cookieName: adminCookieNames[secure ? 0 : 1] };
}

export function requireAdminOrigin(request: Request) {
  if (request.headers.get("origin") !== adminConfig().origin) {
    throw new AppError("ORIGIN_FORBIDDEN", 403, "请求来源不匹配");
  }
}
