import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { AppError } from "../errors";
import { serviceClient } from "../supabase";

export const SESSION_COOKIE = "hm_session";
export const IDLE_SECONDS = 8 * 60 * 60;
export const ABSOLUTE_SECONDS = 24 * 60 * 60;

export function hashSession(
  raw: string,
  pepper = process.env.SESSION_PEPPER ?? "",
) {
  if (pepper.length < 32)
    throw new AppError("SERVER_NOT_CONFIGURED", 503, "Session 安全配置无效");
  return createHash("sha256").update(`${pepper}:${raw}`).digest("hex");
}

export async function createSession(authUserId: string) {
  const raw = randomBytes(32).toString("base64url");
  const now = Date.now();
  const { error } = await serviceClient()
    .from("app_sessions")
    .insert({
      session_hash: hashSession(raw),
      auth_user_id: authUserId,
      expires_at: new Date(now + IDLE_SECONDS * 1000).toISOString(),
      absolute_expires_at: new Date(
        now + ABSOLUTE_SECONDS * 1000,
      ).toISOString(),
    });
  if (error)
    throw new AppError("SESSION_CREATE_FAILED", 500, "无法建立登录会话");
  (await cookies()).set(SESSION_COOKIE, raw, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: IDLE_SECONDS,
    priority: "high",
  });
}

export type CurrentUser = {
  authUserId: string;
  role: "admin" | "teacher";
  displayName: string;
  mustChangePassword: boolean;
};

type SessionRecord = {
  expires_at: string;
  absolute_expires_at: string;
  revoked_at: string | null;
};

export function isSessionRecordActive(
  session: SessionRecord | null,
  now = new Date(),
): session is SessionRecord {
  return Boolean(
    session &&
    !session.revoked_at &&
    new Date(session.expires_at).getTime() > now.getTime() &&
    new Date(session.absolute_expires_at).getTime() > now.getTime(),
  );
}

export function assertSessionAccess(
  profile: {
    status: string;
    role: CurrentUser["role"];
    must_change_password: boolean;
  } | null,
  requiredRole?: CurrentUser["role"],
  options: { allowPasswordChangeRequired?: boolean } = {},
): asserts profile is {
  status: string;
  role: CurrentUser["role"];
  must_change_password: boolean;
} {
  if (!profile || profile.status !== "active")
    throw new AppError("ACCOUNT_DISABLED", 403, "账号已停用");
  if (profile.must_change_password && !options.allowPasswordChangeRequired)
    throw new AppError(
      "PASSWORD_CHANGE_REQUIRED",
      403,
      "首次登录或密码重置后必须先修改密码",
    );
  if (requiredRole && profile.role !== requiredRole)
    throw new AppError("FORBIDDEN", 403, "无权执行此操作");
}

export async function requireSession(
  requiredRole?: CurrentUser["role"],
  options: { allowPasswordChangeRequired?: boolean } = {},
): Promise<CurrentUser> {
  const raw = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!raw)
    throw new AppError("UNAUTHENTICATED", 401, "登录已过期，请重新登录");
  const now = new Date().toISOString();
  const db = serviceClient();
  const { data: session } = await db
    .from("app_sessions")
    .select("auth_user_id,expires_at,absolute_expires_at,revoked_at")
    .eq("session_hash", hashSession(raw))
    .maybeSingle();
  if (!isSessionRecordActive(session, new Date(now))) {
    throw new AppError("SESSION_EXPIRED", 401, "登录已过期，请重新登录");
  }
  const { data: profile } = await db
    .from("profiles")
    .select("auth_user_id,role,status,display_name,must_change_password")
    .eq("auth_user_id", session.auth_user_id)
    .maybeSingle();
  assertSessionAccess(profile, requiredRole, options);
  const nextExpiry = new Date(
    Math.min(
      Date.now() + IDLE_SECONDS * 1000,
      new Date(session.absolute_expires_at).getTime(),
    ),
  ).toISOString();
  await db
    .from("app_sessions")
    .update({ expires_at: nextExpiry, last_seen_at: now })
    .eq("session_hash", hashSession(raw));
  return {
    authUserId: profile.auth_user_id,
    role: profile.role,
    displayName: profile.display_name,
    mustChangePassword: profile.must_change_password,
  };
}

export async function revokeCurrentSession() {
  const store = await cookies();
  const raw = store.get(SESSION_COOKIE)?.value;
  if (raw) {
    const { error } = await serviceClient()
      .from("app_sessions")
      .update({ revoked_at: new Date().toISOString() })
      .eq("session_hash", hashSession(raw));
    if (error)
      throw new AppError("SESSION_REVOKE_FAILED", 500, "退出失败，请重试");
  }
  store.set(SESSION_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}
