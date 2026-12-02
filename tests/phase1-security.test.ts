import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  "supabase/migrations/202608110003_phase1_teaching_loop.sql",
  "utf8",
).toLowerCase();
const teaching = readFileSync("src/server/teacher/teaching.ts", "utf8");
const presentation = readFileSync(
  "src/app/teacher/courseware/[id]/present/presentation.tsx",
  "utf8",
);
const assetsMigration = readFileSync(
  "supabase/migrations/202608110004_phase1_courseware_assets.sql",
  "utf8",
).toLowerCase();
const privateAssetsMigration = readFileSync(
  "supabase/migrations/202608120005_private_courseware_assets.sql",
  "utf8",
).toLowerCase();
const coursewareServer = readFileSync(
  "src/server/teacher/courseware.ts",
  "utf8",
);

describe("phase 1 security and reliability contract", () => {
  it("uses optimistic locking for autosave", () => {
    expect(migration).toContain("current_version=expected_version");
    expect(migration).toContain("version_conflict");
  });
  it("makes publication idempotent per class", () => {
    expect(migration).toContain(
      "unique(actor_user_id,idempotency_key,class_id)",
    );
    expect(migration).toContain("already_applied");
    expect(migration).toContain("pg_advisory_xact_lock");
  });
  it("checks lesson and every class against the session actor", () => {
    expect(migration).toContain("owner_teacher_id=actor_id");
    expect(migration).toContain("teacher_user_id=actor_id");
  });
  it("updates publication and class progress in one database function", () => {
    expect(migration).toContain("insert into public.lesson_publications");
    expect(migration).toContain("update public.classes set current_lesson_id");
  });
  it("pins a courseware version so post-publication drafts stay private", () => {
    expect(migration).toContain(
      "lesson_publications add column if not exists courseware_version",
    );
    expect(migration).toContain("courseware_version=published_version");
    expect(teaching).toContain('.from("courseware_versions")');
    expect(teaching).toContain("snapshot_json");
  });
  it("supports rollback without regenerating a token", () => {
    expect(migration).toContain("rollback_class_publication");
    expect(migration).not.toContain("class_access_tokens");
  });
  it("puts the student token in a URL fragment so it is not sent in HTTP logs", () =>
    expect(teaching).toContain("/class-access#token="));
  it("hashes tokens before database lookup", () => {
    expect(teaching).toContain("tokenHash(raw)");
    expect(teaching).toContain('.eq("token_hash", hash)');
  });
  it("records actor, class, lesson and timestamp for every publication", () => {
    expect(migration).toContain(
      "publication_history(class_id,lesson_id,previous_lesson_id,action,actor_user_id,idempotency_key)",
    );
    expect(migration).toContain(
      "created_at timestamptz not null default now()",
    );
  });
  it("prevents publishing a lesson into a class bound to another course", () =>
    expect(migration).toContain("class course mismatch"));
  it("reuses the same publication idempotency key for network retries", () => {
    expect(presentation).toContain(
      "publishKey.current ??= crypto.randomUUID()",
    );
    expect(presentation).toContain("idempotencyKey: publishKey.current");
  });
  it("keeps asset upload server-only and limits image types and size", () => {
    expect(assetsMigration).toContain("courseware-assets");
    expect(assetsMigration).toContain("10485760");
    expect(assetsMigration).toContain(
      "uploads and deletes are server-only through the service role",
    );
    expect(assetsMigration).not.toContain("create policy");
  });
  it("keeps stored assets private and only exposes short-lived signed reads", () => {
    expect(privateAssetsMigration).toContain("set public = false");
    expect(privateAssetsMigration).not.toContain("image/gif");
    expect(coursewareServer).toContain("createSignedUrl");
    expect(coursewareServer).toContain("stripTransientAssetUrls");
  });
  it("creates lesson and initial courseware atomically", () => {
    expect(assetsMigration).toContain("create_lesson_with_courseware");
    expect(teaching).toMatch(/\.rpc\(\s*"create_lesson_with_courseware"/);
  });
});
