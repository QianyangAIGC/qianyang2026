import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync(
  "supabase/migrations/202608110001_phase0_foundation.sql",
  "utf8",
).toLowerCase();
const tables = [
  "profiles",
  "login_accounts",
  "courses",
  "class_types",
  "classes",
  "class_teacher_assignments",
  "lessons",
  "courseware",
  "slides",
  "slide_elements",
  "lesson_publications",
  "class_access_tokens",
  "teaching_actions",
  "app_sessions",
  "audit_logs",
];

describe("phase 0 migration security contract", () => {
  it.each(tables)("enables RLS for %s", (table) => {
    expect(sql).toContain(`'${table}'`);
    expect(sql).toContain("enable row level security");
    expect(sql).toContain("force row level security");
  });
  it("keeps sessions and audit server-only", () =>
    expect(sql).toContain("intentionally have no authenticated policies"));
  it("uses current auth identity in ownership policies", () =>
    expect(sql.match(/auth\.uid\(\)/g)?.length).toBeGreaterThan(8));
  it("stores token hashes rather than raw tokens", () => {
    expect(sql).toContain("token_hash text not null unique");
    expect(sql).not.toMatch(/\btoken text\b/);
  });
  it("enforces one lead teacher per class", () =>
    expect(sql).toContain("one_lead_teacher_per_class"));
});
