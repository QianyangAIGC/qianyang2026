import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { databaseOptions } from "../../src/db/postgres";
import { connectStudioDatabase } from "../../src/db/studio/client";
import { isolatedDatabaseUrl } from "../../src/db/studio/isolated";
import { migrateStudio } from "../../src/db/studio/migrate";
import {
  auditLogs, icons, labGenerationDays, mediaAssets, projectBlocks, projectCategories, projectCategoryLinks,
  projectServiceLinks, projects, services, users,
} from "../../src/db/studio/schema";
import { createProjectContentService } from "../../src/server/studio/project-content";
import type { AuthService } from "../../src/server/studio/contracts";
import { openAILabProvider, reserveLabGeneration } from "../../src/server/studio/lab-ai";

function databaseError(code: string) {
  return (error: unknown) => {
    for (let current = error; current instanceof Error; current = current.cause) {
      if ("code" in current && current.code === code) return true;
    }
    return false;
  };
}

async function main() {
  const url = isolatedDatabaseUrl("STUDIO_TEST_DATABASE_URL");
  const { db, pool, close } = connectStudioDatabase(databaseOptions({ ...process.env, STUDIO_DATABASE_URL: url }));
  let step = "migration";
  try {
    if (process.env.STUDIO_TEST_LEGACY_SENTINEL === "true") {
      await pool.query("CREATE TABLE IF NOT EXISTS public.phase04_legacy_sentinel (id integer PRIMARY KEY, content text NOT NULL)");
      await pool.query("INSERT INTO public.phase04_legacy_sentinel VALUES (1, 'historical-data') ON CONFLICT DO NOTHING");
    }
    const migrationUrl = process.env.STUDIO_MIGRATION_DATABASE_URL ?? url;
    const appTarget = new URL(url);
    const migrationTarget = new URL(migrationUrl);
    assert.equal(migrationTarget.host, appTarget.host);
    assert.equal(migrationTarget.pathname, appTarget.pathname);
    // Applying twice verifies current-journal replay is idempotent.
    await migrateStudio(migrationUrl);
    const firstJournal = await pool.query("SELECT count(*)::int AS count FROM studio_migrations.applied");
    await migrateStudio(migrationUrl);
    const journal = await pool.query("SELECT count(*)::int AS count FROM studio_migrations.applied");
    assert.ok(journal.rows[0].count >= 1);
    assert.equal(firstJournal.rows[0].count, journal.rows[0].count);
    const schema = await pool.query("SELECT tablename FROM pg_tables WHERE schemaname = 'studio'");
    assert.equal(schema.rowCount, 53);
    if (process.env.STUDIO_TEST_LEGACY_SENTINEL === "true") {
      const legacy = await pool.query("SELECT content FROM public.phase04_legacy_sentinel WHERE id = 1");
      assert.equal(legacy.rows[0].content, "historical-data");
      assert.equal((await pool.query("SELECT to_regclass('studio_verification.roundtrips') AS name")).rows[0].name, "studio_verification.roundtrips");
    }
    console.log("Migration, journal replay and schema inventory: PASS");

    step = "lab quota and provider adapter";
    const testDay = "2099-01-01";
    await db.delete(labGenerationDays).where(eq(labGenerationDays.day, testDay));
    try {
      const reservations = await Promise.all(Array.from({ length: 6 }, () => reserveLabGeneration(db, testDay, 3)));
      assert.deepEqual(reservations.filter((attempt) => attempt !== null).sort(), [1, 2, 3]);
      assert.equal(await reserveLabGeneration(db, testDay, 3), null);
    } finally {
      await db.delete(labGenerationDays).where(eq(labGenerationDays.day, testDay));
    }
    const provider = openAILabProvider("isolated-transport-test", "test-model", async (url, options) => {
      assert.equal(url, "https://api.openai.com/v1/responses");
      const body = JSON.parse(String(options?.body));
      assert.equal(body.store, false);
      assert.equal(body.max_output_tokens, 512);
      assert.equal(body.input, "Test brief for a branded film");
      return Response.json({ status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: "Transport fixture" }] }] });
    });
    assert.equal(await provider.generate("Test brief for a branded film", AbortSignal.timeout(1000)), "Transport fixture");
    console.log("Concurrent PostgreSQL quota reservation and isolated OpenAI transport contract: PASS");

    step = "CRUD and authorization";
    const suffix = randomUUID();
    const [user] = await db.insert(users).values({
      identityProvider: "integration-fixture", identitySubject: suffix, displayName: "Integration test",
    }).returning({ id: users.id });
    const service = createProjectContentService(db, {
      async requireCapability() {
        return { userId: user.id, requestId: randomUUID() };
      },
    } satisfies AuthService);
    const request = new Request("http://localhost");
    const denied = createProjectContentService(db, { async requireCapability() { throw new Error("DENIED"); } });
    await assert.rejects(denied.createProject(request, null), /DENIED/);
    const slug = `integration-${suffix}`;
    const draft = {
      slug, title: "Draft project", summary: "Studio database test", position: 10, coverAssetId: null, publicAuthorized: true,
      blocks: [{ kind: "text", schemaVersion: 1, config: { text: "A text block" }, position: 0 }],
    };
    const first = await service.createProject(request, draft);
    assert.equal(await service.getPublishedProject(slug), null);
    await assert.rejects(service.createProject(request, draft), databaseError("23505"));
    await assert.rejects(service.createProject(request, {
      ...draft, blocks: [{ ...draft.blocks[0], config: { text: "x", component: "arbitrary" } }],
    }), /unrecognized_keys/);
    const updates = await Promise.allSettled([
      service.updateProject(request, first.id, { ...draft, title: "Updated project", expectedVersion: 1 }),
      service.updateProject(request, first.id, { ...draft, title: "Concurrent edit", expectedVersion: 1 }),
    ]);
    assert.equal(updates.filter((result) => result.status === "fulfilled").length, 1);
    assert.equal(updates.filter((result) => result.status === "rejected" && /VERSION_CONFLICT/.test(String(result.reason))).length, 1);

    const [asset] = await db.insert(mediaAssets).values({
      kind: "image", provider: "fixture", bucket: "integration", objectKey: suffix,
      fileName: "test.webp", mimeType: "image/webp", sizeBytes: BigInt(1), status: "ready",
    }).returning({ id: mediaAssets.id });
    const image = { kind: "image", schemaVersion: 1, config: { alt: "Integration fixture" }, position: 1, mediaAssetId: asset.id };
    await service.updateProject(request, first.id, { ...draft, title: "Published project", blocks: [...draft.blocks, image], expectedVersion: 2 });
    await assert.rejects(service.publishProject(request, first.id, 3), /INVALID_ASSET/);
    await db.update(mediaAssets).set({ visibility: "public" }).where(eq(mediaAssets.id, asset.id));
    assert.deepEqual(await service.publishProject(request, first.id, 3), { version: 4 });
    const published = await service.getPublishedProject(slug);
    assert.equal(published?.title, "Published project");
    assert.equal(published?.blocks.length, 2);
    assert.equal("objectKey" in (published ?? {}), false);
    await assert.rejects(service.updateProject(request, first.id, { ...draft, expectedVersion: 4 }), /INVALID_STATE/);
    await db.update(mediaAssets).set({ visibility: "private" }).where(eq(mediaAssets.id, asset.id));
    assert.equal((await service.getPublishedProject(slug))?.blocks.length, 1);
    await service.hideProject(request, first.id, 4);
    assert.equal(await service.getPublishedProject(slug), null);
    await service.deleteProject(request, first.id, 5);
    const [deleted] = await db.select().from(projects).where(eq(projects.id, first.id));
    assert.ok(deleted.deletedAt);
    assert.equal((await db.select().from(auditLogs).where(eq(auditLogs.entityId, first.id))).length, 6);
    console.log("Transactional CRUD, two-writer conflict, publication, asset visibility and audit: PASS");

    step = "foreign keys and indexes";
    await assert.rejects(db.insert(projectCategories).values({
      slug: `invalid-${suffix}`, name: "Invalid icon", iconId: randomUUID(),
    }), databaseError("23503"));
    const [icon] = await db.insert(icons).values({ registryKey: "film", label: "Fixture" })
      .onConflictDoUpdate({ target: icons.registryKey, set: { registryKey: "film" } }).returning({ id: icons.id });
    const [category] = await db.insert(projectCategories).values({
      slug: `integration-${suffix}`, name: "Test category", iconId: icon.id,
    }).returning({ id: projectCategories.id });
    await db.insert(projectCategoryLinks).values({ projectId: first.id, categoryId: category.id });
    await assert.rejects(db.insert(projectCategoryLinks).values({ projectId: first.id, categoryId: category.id }), databaseError("23505"));
    await assert.rejects(db.delete(mediaAssets).where(eq(mediaAssets.id, asset.id)), databaseError("23503"));
    const [businessService] = await db.insert(services).values({ slug: `service-${suffix}`, title: "Integration service" })
      .returning({ id: services.id });
    await db.insert(projectServiceLinks).values({ projectId: first.id, serviceId: businessService.id });
    await assert.rejects(db.insert(projectServiceLinks).values({ projectId: first.id, serviceId: businessService.id }), databaseError("23505"));
    await assert.rejects(db.insert(projectBlocks).values({
      projectId: first.id, kind: "image", position: 3, config: { alt: "Missing asset" },
    }), databaseError("23514"));
    const indexes = await pool.query<{ indexname: string; indexdef: string }>(
      "SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'studio'",
    );
    assert.ok(indexes.rows.some((row) => row.indexname === "knowledge_jobs_queue_idx"));
    assert.ok(indexes.rows.some((row) => row.indexname === "ai_profile_versions_one_published_uq" && row.indexdef.includes("UNIQUE")));
    if (process.env.STUDIO_TEST_REQUIRE_RESTRICTED_ROLE === "true") {
      const grants = await pool.query("SELECT has_schema_privilege(current_user, 'studio', 'USAGE') AS usage, has_schema_privilege(current_user, 'studio', 'CREATE') AS ddl, has_table_privilege(current_user, 'studio.audit_logs', 'UPDATE') AS audit_update");
      assert.deepEqual(grants.rows[0], { usage: true, ddl: false, audit_update: false });
    }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SET LOCAL enable_seqscan = off");
      const plan = await client.query("EXPLAIN SELECT id FROM studio.projects WHERE status = 'published' AND deleted_at IS NULL ORDER BY position, id LIMIT 10");
      assert.match(plan.rows.map((row) => row["QUERY PLAN"]).join("\n"), /projects_published_order_idx/);
      await client.query("ROLLBACK");
    } finally { client.release(); }
    await db.delete(projects).where(eq(projects.id, first.id));
    assert.deepEqual(await db.select().from(projectBlocks).where(eq(projectBlocks.projectId, first.id)), []);
    assert.deepEqual(await db.select().from(projectServiceLinks).where(eq(projectServiceLinks.projectId, first.id)), []);
    await db.delete(services).where(eq(services.id, businessService.id));
    await db.delete(projectCategories).where(eq(projectCategories.id, category.id));
    await db.delete(mediaAssets).where(eq(mediaAssets.id, asset.id));
    console.log("FK rejection, CHECK, unique constraints, CASCADE and query index plan: PASS");
  } catch (error) {
    const code = error instanceof Error && "code" in error && typeof error.code === "string"
      ? error.code.replace(/[^A-Z0-9_]/gi, "").slice(0, 30) : "ASSERTION_OR_QUERY_FAILED";
    console.error(`Studio PostgreSQL suite failed at ${step}: ${code}.`);
    if (error instanceof assert.AssertionError) console.error(error.stack?.split("\n").find((line) => line.includes("studio.integration.ts")));
    process.exitCode = 1;
  } finally {
    await close();
  }
}

void main().catch(() => { console.error("A dedicated STUDIO_TEST_DATABASE_URL is required."); process.exitCode = 1; });
