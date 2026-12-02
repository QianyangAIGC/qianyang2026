import "server-only";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { and, eq, gt, isNull, lt, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { getStudioDatabase } from "@/db/studio/client";
import { adminAccounts, adminLoginLimits, adminSessions, auditLogs, roles, userRoles, users } from "@/db/studio/schema";
import { adminLogin } from "@/features/admin/contracts";
import { AppError } from "@/server/errors";
import type { AuthService, StudioCapability } from "@/server/studio/contracts";
import { absoluteSeconds, adminConfig, adminCookieNames, idleSeconds, requireAdminOrigin } from "./config";
import { configuredProvider, verifyAdminPassword, verifyEnterpriseSupabase } from "./credentials";
import { adminCapabilities } from "./permissions";

type Config = ReturnType<typeof adminConfig>;
const hash = (subject: string, config: Config) => createHmac("sha256", config.pepper).update(subject).digest("hex");
const expired = () => new AppError("UNAUTHENTICATED", 401, "请登录企业管理后台");
const forbidden = () => new AppError("FORBIDDEN", 403, "当前账号没有此操作权限");
const tokenShape = /^[a-zA-Z0-9_-]{43}$/;

async function roleAccess(userId: string) {
  const rows = await getStudioDatabase().select({ key: roles.key, capabilities: roles.capabilities })
    .from(userRoles).innerJoin(roles, eq(roles.id, userRoles.roleId)).where(eq(userRoles.userId, userId));
  const permissions = new Set(rows.flatMap((role) => role.capabilities));
  return { capabilities: adminCapabilities.filter((item) => permissions.has(item)), roles: rows.map((row) => row.key) };
}

async function consumeLoginBudget(username: string, config: Config) {
  const span = 10 * 60 * 1000;
  const start = new Date(Math.floor(Date.now() / span) * span);
  await getStudioDatabase().transaction(async (tx) => {
    for (const [scope, limit] of [["login:all", 100], [`login:${hash(username, config)}`, 8]] as const) {
      const [result] = await tx.insert(adminLoginLimits).values({ scope, windowStart: start, attempts: 1 })
        .onConflictDoUpdate({
          target: [adminLoginLimits.scope, adminLoginLimits.windowStart],
          set: { attempts: sql`${adminLoginLimits.attempts} + 1` },
          setWhere: lt(adminLoginLimits.attempts, limit),
        }).returning({ attempts: adminLoginLimits.attempts });
      if (!result) throw new AppError("RATE_LIMITED", 429, "尝试次数过多，请稍后重试");
    }
  });
}

function cookieOptions(config: Config, maxAge: number) {
  return { httpOnly: true, sameSite: "lax" as const, secure: config.secure, path: "/", priority: "high" as const, maxAge };
}

export async function loginStudioAdmin(request: Request, input: unknown) {
  requireAdminOrigin(request);
  const { username, password } = adminLogin.parse(input);
  const config = adminConfig();
  await consumeLoginBudget(username, config);
  const db = getStudioDatabase();
  const [account] = await db.select({
    id: users.id, provider: users.identityProvider, subject: users.identitySubject, email: users.email,
    displayName: users.displayName, disabledAt: users.disabledAt, passwordHash: adminAccounts.passwordHash,
  }).from(adminAccounts).innerJoin(users, eq(users.id, adminAccounts.userId)).where(eq(adminAccounts.username, username));
  const provider = configuredProvider();
  const verified = provider === "postgres"
    ? await verifyAdminPassword(password, account?.provider === provider ? account.passwordHash : null)
    : !!account?.email && account.provider === provider && await verifyEnterpriseSupabase(account.email, password) === account.subject;
  if (!account || !verified || account.disabledAt) throw new AppError("INVALID_CREDENTIALS", 401, "用户名或密码错误");
  const access = await roleAccess(account.id);
  if (!access.capabilities.includes("admin:access")) throw forbidden();
  const store = await cookies();
  const token = randomBytes(32).toString("base64url");
  const previous = store.get(config.cookieName)?.value;
  const now = new Date();
  await db.transaction(async (tx) => {
    if (previous && tokenShape.test(previous)) {
      await tx.update(adminSessions).set({ revokedAt: now, updatedAt: now })
        .where(and(eq(adminSessions.tokenHash, hash(previous, config)), isNull(adminSessions.revokedAt)));
    }
    const [session] = await tx.insert(adminSessions).values({
      userId: account.id, tokenHash: hash(token, config),
      expiresAt: new Date(now.getTime() + idleSeconds * 1000),
      absoluteExpiresAt: new Date(now.getTime() + absoluteSeconds * 1000),
    }).returning({ id: adminSessions.id });
    await tx.insert(auditLogs).values({
      actorId: account.id, requestId: randomUUID(), action: "admin.login",
      entityType: "admin_session", entityId: session.id,
    });
  });
  store.set(config.cookieName, token, cookieOptions(config, absoluteSeconds));
  return { displayName: account.displayName };
}

async function getStudioPrincipal() {
  const store = await cookies();
  if (!adminCookieNames.some((name) => store.has(name))) throw expired();
  const config = adminConfig();
  const token = store.get(config.cookieName)?.value;
  if (!token || !tokenShape.test(token)) throw expired();
  const now = new Date();
  const db = getStudioDatabase();
  const [principal] = await db.select({
    userId: users.id, displayName: users.displayName, sessionId: adminSessions.id,
    updatedAt: adminSessions.updatedAt, absoluteExpiresAt: adminSessions.absoluteExpiresAt,
  }).from(adminSessions).innerJoin(users, eq(users.id, adminSessions.userId)).where(and(
    eq(adminSessions.tokenHash, hash(token, config)), isNull(adminSessions.revokedAt), isNull(users.disabledAt),
    eq(users.identityProvider, configuredProvider()), gt(adminSessions.expiresAt, now), gt(adminSessions.absoluteExpiresAt, now),
  ));
  if (!principal) throw expired();
  const access = await roleAccess(principal.userId);
  if (now.getTime() - principal.updatedAt.getTime() > 60_000) {
    await db.update(adminSessions).set({
      updatedAt: now,
      expiresAt: new Date(Math.min(now.getTime() + idleSeconds * 1000, principal.absoluteExpiresAt.getTime())),
    }).where(and(eq(adminSessions.id, principal.sessionId), isNull(adminSessions.revokedAt), lt(adminSessions.updatedAt, now)));
  }
  return { userId: principal.userId, displayName: principal.displayName, sessionId: principal.sessionId, ...access };
}

export async function requireStudioAdmin(capability: StudioCapability = "admin:access") {
  const principal = await getStudioPrincipal();
  if (!principal.capabilities.includes("admin:access") || !principal.capabilities.includes(capability)) throw forbidden();
  return principal;
}

export const studioAuthService: AuthService = {
  async requireCapability(request, capability) {
    if (!["GET", "HEAD"].includes(request.method)) requireAdminOrigin(request);
    const actor = await requireStudioAdmin(capability);
    return { userId: actor.userId, requestId: randomUUID() };
  },
};

export async function logoutStudioAdmin(request: Request) {
  requireAdminOrigin(request);
  const config = adminConfig();
  const principal = await getStudioPrincipal().catch((error: unknown) => {
    if (error instanceof AppError && error.status === 401) return null;
    throw error;
  });
  if (principal) {
    await getStudioDatabase().transaction(async (tx) => {
      const now = new Date();
      const [session] = await tx.update(adminSessions).set({ revokedAt: now, updatedAt: now })
        .where(and(eq(adminSessions.id, principal.sessionId), isNull(adminSessions.revokedAt))).returning({ id: adminSessions.id });
      if (session) await tx.insert(auditLogs).values({
        actorId: principal.userId, requestId: randomUUID(), action: "admin.logout",
        entityType: "admin_session", entityId: session.id,
      });
    });
  }
  (await cookies()).set(config.cookieName, "", cookieOptions(config, 0));
  if (!principal) throw expired();
}
