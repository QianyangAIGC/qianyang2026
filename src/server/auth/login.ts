import "server-only";
import { createHash } from "node:crypto";
import { AppError } from "../errors";
import { serviceClient } from "../supabase";
import { createSession } from "./session";

export const normalizeUsername = (value: string) =>
  value.trim().normalize("NFKC").toLowerCase();

export async function login(username: string, password: string, ip?: string) {
  const db = serviceClient();
  const normalized = normalizeUsername(username);
  const { data: account } = await db
    .from("login_accounts")
    .select("auth_user_id,internal_email")
    .eq("username_normalized", normalized)
    .maybeSingle();
  let authenticated = false;
  if (account) {
    const { error } = await db.auth.signInWithPassword({
      email: account.internal_email,
      password,
    });
    authenticated = !error;
  }
  const ipHash = ip ? createHash("sha256").update(ip).digest("hex") : null;
  if (!account || !authenticated) {
    await db
      .from("audit_logs")
      .insert({ action: "auth.login", outcome: "failure", ip_hash: ipHash });
    throw new AppError("INVALID_CREDENTIALS", 401, "用户名或密码错误");
  }
  const { data: profile } = await db
    .from("profiles")
    .select("status")
    .eq("auth_user_id", account.auth_user_id)
    .single();
  if (profile?.status !== "active") {
    await db.from("audit_logs").insert({
      actor_user_id: account.auth_user_id,
      action: "auth.login",
      outcome: "failure",
      ip_hash: ipHash,
      metadata: { reason: "account_disabled" },
    });
    throw new AppError("ACCOUNT_DISABLED", 403, "账号已停用");
  }
  await createSession(account.auth_user_id);
  await db
    .from("profiles")
    .update({ last_login_at: new Date().toISOString() })
    .eq("auth_user_id", account.auth_user_id);
  await db.from("audit_logs").insert({
    actor_user_id: account.auth_user_id,
    action: "auth.login",
    outcome: "success",
    ip_hash: ipHash,
  });
}
