import { sql } from "drizzle-orm";
import { check, index, integer, jsonb, primaryKey, text, unique, uuid } from "drizzle-orm/pg-core";
import { entityId, instant, studio, timestamps } from "./base";

export const users = studio.table("users", {
  id: entityId(),
  identityProvider: text("identity_provider").notNull(),
  identitySubject: text("identity_subject").notNull(),
  displayName: text("display_name").notNull(),
  email: text("email"),
  disabledAt: instant("disabled_at"),
  ...timestamps(),
}, (table) => [unique("users_identity_uq").on(table.identityProvider, table.identitySubject)]);

export const roles = studio.table("roles", {
  id: entityId(),
  key: text("key").notNull().unique(),
  label: text("label").notNull(),
  capabilities: jsonb("capabilities").$type<string[]>().default([]).notNull(),
  ...timestamps(),
}, (table) => [check("roles_capabilities_array", sql`jsonb_typeof(${table.capabilities}) = 'array'`)]);

export const userRoles = studio.table("user_roles", {
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  roleId: uuid("role_id").notNull().references(() => roles.id),
  assignedBy: uuid("assigned_by").references(() => users.id, { onDelete: "set null" }),
  ...timestamps(),
}, (table) => [
  primaryKey({ columns: [table.userId, table.roleId] }),
  index("user_roles_role_idx").on(table.roleId, table.userId),
]);

export const adminAccounts = studio.table("admin_accounts", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  username: text("username").notNull().unique(),
  passwordHash: text("password_hash"),
  ...timestamps(),
});

export const adminSessions = studio.table("admin_sessions", {
  id: entityId(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: instant("expires_at").notNull(),
  absoluteExpiresAt: instant("absolute_expires_at").notNull(),
  revokedAt: instant("revoked_at"),
  ...timestamps(),
}, (table) => [
  index("admin_sessions_user_idx").on(table.userId),
  index("admin_sessions_expiry_idx").on(table.absoluteExpiresAt),
  check("admin_sessions_expiry_check", sql`${table.expiresAt} <= ${table.absoluteExpiresAt}`),
]);

export const adminLoginLimits = studio.table("admin_login_limits", {
  scope: text("scope").notNull(),
  windowStart: instant("window_start").notNull(),
  attempts: integer("attempts").notNull(),
}, (table) => [
  primaryKey({ columns: [table.scope, table.windowStart] }),
  index("admin_login_limits_window_idx").on(table.windowStart),
  check("admin_login_limits_attempts_check", sql`${table.attempts} > 0`),
]);
