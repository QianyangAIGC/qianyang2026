import assert from "node:assert/strict";
import { once } from "node:events";
import { randomBytes, randomUUID } from "node:crypto";
import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import pg from "pg";

const databaseUrl = process.env.STUDIO_ADMIN_TEST_DATABASE_URL;
const target = databaseUrl ? new URL(databaseUrl) : null;
if (!target || !["postgres:", "postgresql:"].includes(target.protocol) ||
    !["127.0.0.1", "localhost", "[::1]"].includes(target.hostname) ||
    !/^\/studio_test_[a-z0-9_]+$/.test(target.pathname)) {
  throw new Error("Use a new, dedicated loopback studio_test_* database in STUDIO_ADMIN_TEST_DATABASE_URL.");
}

const portReservation = createServer().listen(0, "127.0.0.1");
await once(portReservation, "listening");
const { port } = portReservation.address();
await new Promise((resolve) => portReservation.close(resolve));
const base = `http://127.0.0.1:${port}`;
const assetsTest = process.argv.includes("--assets");
const projectsTest = process.argv.includes("--projects");
const brandTest = process.argv.includes("--brand");
const capabilitiesTest = process.argv.includes("--capabilities");
const showroomTest = process.argv.includes("--showroom");
const realGatewayTest = process.argv.includes("--ai-real");
const gatewayTest = realGatewayTest || process.argv.includes("--ai-gateway");
const knowledgeTest = process.argv.includes("--knowledge");
const profileTest = process.argv.includes("--profiles");
const phase14Test = process.argv.includes("--phase14");
const qualityTest = process.argv.includes("--quality");
const probeTest = process.argv.includes("--verification");
const adminTest = !(assetsTest || projectsTest || brandTest || capabilitiesTest || showroomTest || gatewayTest || knowledgeTest || profileTest || phase14Test || qualityTest || probeTest);
const suite = probeTest ? "verification" : qualityTest ? "studio-quality" : phase14Test ? "studio-phase14" : profileTest ? "studio-ai-profiles" : knowledgeTest ? "studio-knowledge" : gatewayTest ? "studio-ai-gateway" : showroomTest ? "studio-showroom" : capabilitiesTest ? "studio-capabilities" : brandTest ? "studio-brand"
  : projectsTest ? "studio-project-cms" : assetsTest ? "studio-assets" : "studio-admin";
const assetsRoot = `.local/asset-acceptance/${randomUUID()}`;
const username = "studio_test_admin";
const password = randomBytes(32).toString("base64url");
const env = {
  ...process.env,
  STUDIO_APP_ENV: "test",
  STUDIO_PLATFORM: "generic",
  STUDIO_AUTH_PROVIDER: "postgres",
  STUDIO_DATABASE_SSL: "disable",
  STUDIO_DATABASE_URL: databaseUrl,
  STUDIO_ADMIN_ORIGIN: base,
  STUDIO_PUBLIC_ORIGIN: base,
  STUDIO_SESSION_PEPPER: randomBytes(48).toString("hex"),
  STUDIO_ASSET_STORAGE_PROVIDER: "local",
  STUDIO_ASSET_LOCAL_DIR: assetsRoot,
  STUDIO_ENABLE_PROBES: probeTest ? "true" : "false",
  STUDIO_PROBE_TOKEN: probeTest ? randomBytes(32).toString("hex") : "",
  STUDIO_ENV_SENTINEL: probeTest ? "phase15-isolated-probe" : "",
  STUDIO_STORAGE_PROVIDER: "local",
  STUDIO_LOCAL_STORAGE_DIR: `${assetsRoot}/probes`,
  STUDIO_LAB_OPENAI_API_KEY: "",
  STUDIO_LAB_OPENAI_MODEL: "",
  STUDIO_AI_KEY_GEMINI: "", STUDIO_AI_KEY_QWEN: "", STUDIO_AI_KEY_MISTRAL: "",
  STUDIO_AI_KEY_DEEPSEEK: "",
  STUDIO_AI_KEY_OPENAI: realGatewayTest ? process.env.STUDIO_AI_KEY_OPENAI ?? "" : "",
  STUDIO_E2E_REAL_AI_MODEL: realGatewayTest ? process.env.STUDIO_E2E_REAL_AI_MODEL ?? "" : "",
};
if (realGatewayTest && (!env.STUDIO_AI_KEY_OPENAI || !env.STUDIO_E2E_REAL_AI_MODEL)) {
  throw new Error("The live run requires an authorized server key and model in the process environment.");
}

async function run(args, addition = {}) {
  const child = spawn(process.execPath, args, { env: { ...env, ...addition }, stdio: "inherit", windowsHide: true });
  const [status] = await once(child, "exit");
  assert.equal(status, 0, `Subprocess failed: ${args.at(-1)}`);
}

const typescript = ["--conditions=react-server", "--import", "tsx"];
await run([...typescript, "scripts/migrate-studio.ts"], { STUDIO_MIGRATION_DATABASE_URL: databaseUrl });
await run([...typescript, "scripts/bootstrap-studio-admin.ts"], {
  STUDIO_BOOTSTRAP_DATABASE_URL: databaseUrl,
  STUDIO_BOOTSTRAP_ADMIN_USERNAME: username,
  STUDIO_BOOTSTRAP_ADMIN_PASSWORD: password,
  STUDIO_BOOTSTRAP_ADMIN_NAME: "验收管理员",
});
await run([...typescript, "scripts/seed-studio-dev.ts"], { STUDIO_SEED_DATABASE_URL: databaseUrl });
if (probeTest) await run([...typescript, "scripts/setup-verification-db.ts"]);

const database = new pg.Pool({ connectionString: databaseUrl, ssl: false, max: 1 });
async function prepareStatistics() {
  await database.query("INSERT INTO studio.knowledge_bases (key, title) VALUES ('e2e-knowledge','验收知识库')");
  await database.query(
    "INSERT INTO studio.media_assets (kind, provider, bucket, object_key, file_name, mime_type, size_bytes, status, visibility) VALUES ('image','test','isolated','e2e-cover','e2e-cover.webp','image/webp',12,'ready','public')",
  );
  await database.query("INSERT INTO studio.ai_providers (key, driver, secret_ref, enabled) VALUES ('e2e-provider', 'test', 'STUDIO_TEST_PROVIDER_KEY', true)");
  const { rows: [counts] } = await database.query(`
    SELECT
      (SELECT count(*)::int FROM studio.projects WHERE deleted_at IS NULL) AS "projectTotal",
      (SELECT count(*)::int FROM studio.projects WHERE status = 'published' AND deleted_at IS NULL) AS "publishedTotal",
      (SELECT count(*)::int FROM studio.media_assets WHERE deleted_at IS NULL) AS "assetTotal",
      (SELECT count(*)::int FROM studio.knowledge_bases) AS "knowledgeTotal"
  `);
  return { ...counts, ai: { enabledProviders: 1, availableProfiles: 0 } };
}

async function assertCapabilityAndDisable() {
  const login = await fetch(`${base}/api/v1/auth/login`, {
    method: "POST", headers: { Origin: base, "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.getSetCookie().find((entry) => entry.startsWith("studio_session="))?.split(";")[0];
  assert.ok(cookie);
  const { rows: [role] } = await database.query("SELECT id, capabilities FROM studio.roles WHERE key = 'admin'");
  try {
    await database.query("UPDATE studio.roles SET capabilities = $1 WHERE id = $2", [JSON.stringify(["admin:access", "content:read"]), role.id]);
    const read = await fetch(`${base}/api/v1/admin/projects`, { headers: { Cookie: cookie } });
    assert.equal(read.status, 200);
    const write = await fetch(`${base}/api/v1/admin/projects`, {
      method: "POST", headers: { Origin: base, Cookie: cookie, "Content-Type": "application/json" }, body: "{}",
    });
    assert.equal(write.status, 403);
    await database.query(
      "UPDATE studio.users SET disabled_at = now() WHERE id = (SELECT user_id FROM studio.admin_accounts WHERE username = $1)", [username],
    );
    const disabled = await fetch(`${base}/api/v1/auth/me`, { headers: { Cookie: cookie } });
    assert.equal(disabled.status, 401);
  } finally {
    await database.query("UPDATE studio.roles SET capabilities = $1 WHERE id = $2", [JSON.stringify(role.capabilities), role.id]);
    await database.query(
      "UPDATE studio.users SET disabled_at = NULL WHERE id = (SELECT user_id FROM studio.admin_accounts WHERE username = $1)", [username],
    );
  }
  console.log("Capability change and account disable take effect on an existing session.");
}

async function assertAssetIndex() {
  const { rows } = await database.query("SELECT object_key, size_bytes FROM studio.media_assets WHERE provider = 'local' AND status = 'ready'");
  assert.equal(rows.length, 4, "Five uploads succeeded and one was deleted.");
  const files = await readdir(path.join(assetsRoot, "studio-assets"));
  assert.deepEqual(files.sort(), rows.map((row) => path.basename(row.object_key)).sort());
  for (const row of rows) assert.equal((await stat(path.join(assetsRoot, row.object_key))).size, Number(row.size_bytes));
  const { rows: [deletions] } = await database.query("SELECT count(*)::int AS count FROM studio.media_deletions");
  assert.equal(deletions.count, 0);
  console.log("PostgreSQL asset index and local object files match, including deletion.");
}

const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port)], {
  env, stdio: "inherit", windowsHide: true,
});
const worker = knowledgeTest ? spawn(process.execPath, [...typescript, "scripts/studio-knowledge-worker.ts", "--watch"], {
  env, stdio: "inherit", windowsHide: true,
}) : null;
try {
  const expectedCounts = adminTest ? await prepareStatistics() : null;
  if (phase14Test) {
    await database.query(
      `WITH provider AS (
        INSERT INTO studio.ai_providers (key, driver, secret_ref, enabled, gateway_config)
        VALUES ('phase14-browser-fixture', 'openai_compatible', 'STUDIO_AI_KEY_OPENAI', true, '{"modelKey":"phase14-browser-model"}')
        RETURNING id
      )
      INSERT INTO studio.ai_models (provider_id, model_key, kind, enabled)
      SELECT id, 'phase14-browser-model', 'chat', true FROM provider`,
    );
  }
  let ready = false;
  for (let attempt = 0; attempt < 60 && server.exitCode === null; attempt++) {
    try {
      ready = (await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(500) })).ok;
      if (ready) break;
    } catch { /* Wait for the local production server. */ }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  assert.equal(ready, true, "Local production server did not start.");
  if (probeTest) {
    await run([...typescript, "scripts/verify-services.ts"]);
    await run(["scripts/smoke.mjs"], { STUDIO_VERIFY_BASE_URL: base });
  }
  await run(["node_modules/@playwright/test/cli.js", "test", "--output", `.local/playwright/${suite}`, `tests/e2e/${suite}.spec.ts`], {
    STUDIO_VERIFY_BASE_URL: base, STUDIO_E2E_ADMIN_USERNAME: username, STUDIO_E2E_ADMIN_PASSWORD: password,
    ...(expectedCounts ? { STUDIO_E2E_EXPECTED_COUNTS: JSON.stringify(expectedCounts) } : {}),
  });
  if (assetsTest) await assertAssetIndex();
  else if (adminTest) await assertCapabilityAndDisable();
} finally { worker?.kill(); server.kill(); await database.end(); }
