import "server-only";
import { AppError } from "../errors";
import { serviceClient } from "../supabase";
import { normalizeUsername } from "../auth/login";
import { audit } from "../audit";

async function requireTeacherTarget(targetUserId: string) {
  const { data, error } = await serviceClient()
    .from("profiles")
    .select("role")
    .eq("auth_user_id", targetUserId)
    .maybeSingle();
  if (error || data?.role !== "teacher")
    throw new AppError("INVALID_TEACHER_TARGET", 400, "目标讲师不存在");
}

export async function createTeacher(
  actorId: string,
  input: { username: string; displayName: string; initialPassword: string },
) {
  const db = serviceClient();
  const normalized = normalizeUsername(input.username);
  const internalEmail = `${crypto.randomUUID()}@${process.env.INTERNAL_AUTH_EMAIL_DOMAIN ?? "auth.invalid"}`;
  const { data, error } = await db.auth.admin.createUser({
    email: internalEmail,
    password: input.initialPassword,
    email_confirm: true,
  });
  if (error || !data.user)
    throw new AppError(
      "ACCOUNT_CREATE_FAILED",
      409,
      "无法创建账号，用户名可能已存在",
    );
  const userId = data.user.id;
  const { error: profileError } = await db.from("profiles").insert({
    auth_user_id: userId,
    display_name: input.displayName,
    role: "teacher",
    must_change_password: true,
  });
  const { error: loginError } = profileError
    ? { error: profileError }
    : await db.from("login_accounts").insert({
        auth_user_id: userId,
        username: input.username.trim(),
        username_normalized: normalized,
        internal_email: internalEmail,
      });
  if (loginError) {
    await db.auth.admin.deleteUser(userId);
    throw new AppError(
      "ACCOUNT_CREATE_FAILED",
      409,
      "无法创建账号，用户名可能已存在",
    );
  }
  await audit(actorId, "admin.account.create", "success", {
    targetUserId: userId,
  });
  return { authUserId: userId, username: input.username.trim() };
}

export async function disableTeacher(actorId: string, targetUserId: string) {
  const db = serviceClient();
  await requireTeacherTarget(targetUserId);
  const { error } = await db.rpc("disable_account", {
    target_user_id: targetUserId,
    actor_id: actorId,
  });
  if (error)
    throw new AppError("ACCOUNT_DISABLE_FAILED", 400, "无法停用该账号");
  await db.auth.admin.updateUserById(targetUserId, { ban_duration: "876000h" });
}

export async function resetTeacherPassword(
  actorId: string,
  targetUserId: string,
  newPassword: string,
) {
  const db = serviceClient();
  await requireTeacherTarget(targetUserId);
  const { error: prepareError } = await db.rpc(
    "prepare_teacher_password_reset",
    { target_user_id: targetUserId, actor_id: actorId },
  );
  if (prepareError)
    throw new AppError("PASSWORD_RESET_FAILED", 400, "无法重置密码");
  const { error } = await db.auth.admin.updateUserById(targetUserId, {
    password: newPassword,
  });
  if (error) throw new AppError("PASSWORD_RESET_FAILED", 400, "无法重置密码");
  await audit(actorId, "admin.account.password_reset", "success", {
    targetUserId,
  });
}
