import assert from "node:assert/strict";

// Against an already running local/Coze server; no secrets in URLs, output or reports.
const base = process.env.STUDIO_VERIFY_BASE_URL ?? "http://127.0.0.1:3000";
const headers = process.env.STUDIO_PROBE_TOKEN ? { Authorization: `Bearer ${process.env.STUDIO_PROBE_TOKEN}` } : {};
let failures = 0;
async function check(name, run) {
  try { await run(); console.log(`${name}: PASS`); }
  catch { failures++; console.error(`${name}: FAIL (details suppressed)`); }
}
async function fetchProbe(path, options = {}) {
  return fetch(new URL(path, base), { ...options, signal: AbortSignal.timeout(15000) });
}
await check("Homepage", async () => {
  const response = await fetchProbe("/");
  assert.equal(response.status, 200);
  assert.match(await response.text(), /AIGC Studio/);
});
await check("Health liveness", async () => {
  const response = await fetchProbe("/api/health");
  assert.equal(response.status, 200);
  assert.equal((await response.json()).status, "ok");
});
await check("Dynamic request (no cached nonce)", async () => {
  const first = await (await fetchProbe("/api/verification/dynamic")).json();
  const second = await (await fetchProbe("/api/verification/dynamic")).json();
  assert.ok(first.requestId);
  assert.notEqual(first.requestId, second.requestId);
});
await check("Protected probe rejects unauthenticated request", async () => {
  const response = await fetchProbe("/api/verification/database", { method: "POST" });
  assert.ok([401, 404].includes(response.status));
});
for (const [name, path, method] of [
  ["Server environment", "environment", "GET"],
  ["PostgreSQL roundtrip", "database", "POST"],
  ["Storage roundtrip", "storage", "POST"],
]) {
  await check(name, async () => {
    assert.ok(process.env.STUDIO_PROBE_TOKEN);
    const response = await fetchProbe(`/api/verification/${path}`, { method, headers });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.status, "passed");
    if (path === "environment") assert.equal(result.serverMarkerPresent, true);
  });
}
await check("SSE arrives incrementally, then closes", async () => {
  const response = await fetchProbe("/api/verification/sse?seconds=3", { headers });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /text\/event-stream/);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const arrivals = [];
  let body = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    arrivals.push(Date.now());
    body += decoder.decode(value, { stream: true });
  }
  assert.match(body, /event: start/);
  assert.match(body, /event: done/);
  assert.equal((body.match(/event: tick/g) ?? []).length, 3);
  assert.ok(arrivals.length >= 3);
  assert.ok(arrivals.at(-1) - arrivals[0] >= 1800);
});
await check("GLB served as valid binary fixture", async () => {
  const response = await fetchProbe("/models/verification.glb");
  assert.equal(response.status, 200);
  const bytes = new DataView(await response.arrayBuffer());
  assert.equal(bytes.getUint32(0, true), 0x46546c67);
  assert.equal(bytes.getUint32(4, true), 2);
  assert.equal(bytes.getUint32(8, true), bytes.byteLength);
});
process.exitCode = failures ? 1 : 0;
