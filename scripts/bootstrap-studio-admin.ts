import { loadEnvConfig } from "@next/env";
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { databaseOptions } from "../src/db/postgres";
import { connectStudioDatabase } from "../src/db/studio/client";
import { adminAccounts, auditLogs, roles, userRoles, users } from "../src/db/studio/schema";
import { adminUsername } from "../src/features/admin/contracts";
import { configuredProvider, hashAdminPassword, verifyEnterpriseSupabase } from "../src/server/studio/admin/credentials";
import { adminCapabilities } from "../src/server/studio/admin/permissions";

async function main() {
  const input = z.object({
    STUDIO_APP_ENV: z.enum(["local", "test", "staging", "production"]),
    STUDIO_BOOTSTRAP_DATABASE_URL: z.url(),
    STUDIO_BOOTSTRAP_ADMIN_USERNAME: adminUsername,
    STUDIO_BOOTSTRAP_ADMIN_NAME: z.string().trim().min(1).max(100),
    STUDIO_BOOTSTRAP_ADMIN_PASSWORD: z.string().min(12).max(256),
    STUDIO_BOOTSTRAP_ADMIN_EMAIL: z.preprocess((value) => value || undefined, z.email().optional()),
  }).parse(process.env);
  const provider = configuredProvider();
  const email = input.STUDIO_BOOTSTRAP_ADMIN_EMAIL;
  const password = input.STUDIO_BOOTSTRAP_ADMIN_PASSWORD;
  const credentials = provider === "supabase"
    ? { subject: email ? await verifyEnterpriseSupabase(email, password) : null, passwordHash: null }
    : { subject: randomUUID(), passwordHash: await hashAdminPassword(password) };
  if (!credentials.subject) throw new Error("IDENTITY_NOT_VERIFIED");
  const subject = credentials.subject;
  const connect = connectStudioDatabase(databaseOptions({ ...process.env, STUDIO_DATABASE_URL: input.STUDIO_BOOTSTRAP_DATABASE_URL }));
  try {
    await connect.db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(1937010068, 5)`);
      const existing = await tx.select({ id: userRoles.userId }).from(userRoles)
        .innerJoin(roles, eq(roles.id, userRoles.roleId)).where(eq(roles.key, "admin")).limit(1);
      if (existing.length) throw new Error("ADMIN_ALREADY_INITIALIZED");
      const [role] = await tx.insert(roles).values({
        key: "admin", label: "管理员", capabilities: [...adminCapabilities],
      }).onConflictDoUpdate({
        target: roles.key, set: { capabilities: [...adminCapabilities], updatedAt: new Date() },
      }).returning({ id: roles.id });
      const [user] = await tx.insert(users).values({
        identityProvider: provider, identitySubject: subject, displayName: input.STUDIO_BOOTSTRAP_ADMIN_NAME, email,
      }).returning({ id: users.id });
      await tx.insert(adminAccounts).values({ userId: user.id, username: input.STUDIO_BOOTSTRAP_ADMIN_USERNAME, passwordHash: credentials.passwordHash });
      await tx.insert(userRoles).values({ userId: user.id, roleId: role.id });
      await tx.insert(auditLogs).values({
        actorId: user.id, requestId: randomUUID(), action: "admin.bootstrap", entityType: "user", entityId: user.id,
      });
    });
    console.log("Studio administrator initialized.");
  } finally {
    await connect.close();
  }
}

loadEnvConfig(process.cwd());
void main().catch(() => {
  console.error("Studio administrator initialization rejected. Check explicit bootstrap settings, migrations, identity and whether an admin already exists.");
  process.exitCode = 1;
});
