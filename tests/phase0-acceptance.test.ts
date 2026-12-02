import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AppError } from "@/server/errors";
import {
  assertSessionAccess,
  isSessionRecordActive,
} from "@/server/auth/session";

const migration1 = readFileSync(
  "supabase/migrations/202608110001_phase0_foundation.sql",
  "utf8",
).toLowerCase();
const migration2 = readFileSync(
  "supabase/migrations/202608110002_phase0_admin_functions.sql",
  "utf8",
).toLowerCase();

describe("Phase 0 acceptance contracts", () => {
  it("forces password change before any protected role endpoint", () => {
    expect(() =>
      assertSessionAccess(
        { status: "active", role: "teacher", must_change_password: true },
        "teacher",
      ),
    ).toThrowError(
      expect.objectContaining({
        code: "PASSWORD_CHANGE_REQUIRED",
        status: 403,
      }) as AppError,
    );
  });

  it("allows only the password-change bootstrap path while flagged", () => {
    expect(() =>
      assertSessionAccess(
        { status: "active", role: "teacher", must_change_password: true },
        undefined,
        { allowPasswordChangeRequired: true },
      ),
    ).not.toThrow();
  });

  it("returns 403 when a teacher calls an admin endpoint", () => {
    expect(() =>
      assertSessionAccess(
        { status: "active", role: "teacher", must_change_password: false },
        "admin",
      ),
    ).toThrowError(
      expect.objectContaining({ code: "FORBIDDEN", status: 403 }) as AppError,
    );
  });

  it("rejects disabled accounts even with an otherwise valid session", () => {
    expect(() =>
      assertSessionAccess(
        { status: "disabled", role: "teacher", must_change_password: false },
        "teacher",
      ),
    ).toThrowError(
      expect.objectContaining({
        code: "ACCOUNT_DISABLED",
        status: 403,
      }) as AppError,
    );
  });

  it("keeps a non-expired session valid across page refreshes", () => {
    expect(
      isSessionRecordActive(
        {
          expires_at: "2026-08-11T12:00:00.000Z",
          absolute_expires_at: "2026-08-12T00:00:00.000Z",
          revoked_at: null,
        },
        new Date("2026-08-11T11:00:00.000Z"),
      ),
    ).toBe(true);
  });

  it("invalidates a revoked session immediately", () => {
    expect(
      isSessionRecordActive(
        {
          expires_at: "2026-08-11T12:00:00.000Z",
          absolute_expires_at: "2026-08-12T00:00:00.000Z",
          revoked_at: "2026-08-11T11:00:00.000Z",
        },
        new Date("2026-08-11T11:00:01.000Z"),
      ),
    ).toBe(false);
  });

  it("keeps username mapping server-only under RLS", () => {
    expect(migration1).toContain(
      "login_accounts, app_sessions and audit_logs intentionally have no authenticated policies",
    );
    expect(migration1).not.toContain(
      "create policy admin_login_accounts on public.login_accounts",
    );
  });

  it("makes every explicitly-created policy replayable", () => {
    const policyNames = [...migration1.matchAll(/create policy\s+(\w+)/g)].map(
      (match) => match[1],
    );
    for (const policy of policyNames)
      expect(migration1).toContain(`drop policy if exists ${policy}`);
  });

  it("resets only teacher passwords and revokes their sessions", () => {
    expect(migration2).toContain("prepare_teacher_password_reset");
    expect(migration2).toMatch(
      /where auth_user_id=target_user_id and role='teacher'/,
    );
    expect(migration2).toMatch(
      /update public\.app_sessions set revoked_at=now\(\)/,
    );
  });

  it("never references service_role from browser-reachable source", () => {
    const files: string[] = [];
    const walk = (directory: string) => {
      for (const entry of readdirSync(directory, { withFileTypes: true })) {
        const path = join(directory, entry.name);
        if (entry.isDirectory()) walk(path);
        else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) files.push(path);
      }
    };
    for (const directory of ["src/app", "src/components", "src/features"])
      walk(directory);
    const browserReachableSource = files
      .map((file) => readFileSync(file, "utf8"))
      .join("\n");
    expect(browserReachableSource).not.toMatch(
      /SUPABASE_SERVICE_ROLE_KEY|\bservice_role\b/,
    );
  });

  it("accepts username and password rather than an email at the public login API", () => {
    const route = readFileSync("src/app/api/auth/login/route.ts", "utf8");
    expect(route).toContain("username:");
    expect(route).toContain("password:");
    expect(route).not.toMatch(/email\s*:/);
  });
});
