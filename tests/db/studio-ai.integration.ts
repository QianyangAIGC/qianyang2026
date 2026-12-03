import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { closeStudioDatabase, getStudioDatabase } from "../../src/db/studio/client";
import { isolatedDatabaseUrl } from "../../src/db/studio/isolated";
import { migrateStudio } from "../../src/db/studio/migrate";
import { aiProviders, users } from "../../src/db/studio/schema";
import { providerInput, type ProviderConfig } from "../../src/features/ai-gateway/contracts";
import { createProvider } from "../../src/server/studio/ai/adapters";
import { beginGatewayChat, readGatewaySession, stopGatewayChat } from "../../src/server/studio/ai/gateway";
import { changeProvider, checkProvider, listProviders, saveProvider } from "../../src/server/studio/ai/providers";
import { isPublicProviderAddress, providerTarget, selectProviderAddress, type ProviderTransport } from "../../src/server/studio/ai/transport";
import { AppError } from "../../src/server/errors";

const expectError = (code: string) => (error: unknown) => error instanceof AppError && error.code === code;
const wire = (body: string) => new Response(body, { headers: { "Content-Type": "text/event-stream" } });
const event = (data: unknown, name = "message") => `event: ${name}\r\ndata: ${JSON.stringify(data)}\r\n\r\n`;
const signal = new AbortController().signal;
const openai = providerInput.parse({ title: "Isolated transport A", driver: "openai_compatible", baseUrl: "https://api.openai.com",
  endpoint: "/v1/chat/completions", secretRef: "STUDIO_AI_KEY_OPENAI", modelKey: "isolated-fixture-a",
  temperature: 1, maxTokens: 128, timeoutMs: 3000, streaming: true, dailyLimit: 3, concurrency: 1 });
const second = { ...openai, title: "Isolated transport B", modelKey: "isolated-fixture-b", streaming: false };

const publicKey = randomBytes(24).toString("hex");
process.env.STUDIO_AI_KEY_OPENAI = publicKey;
process.env.STUDIO_AI_KEY_COZE = randomBytes(24).toString("hex");
process.env.STUDIO_AI_KEY_TEST_PARTNER = randomBytes(24).toString("hex");
process.env.STUDIO_AI_KEY_HOSTS = "STUDIO_AI_KEY_TEST_PARTNER=partner.example";
process.env.STUDIO_SESSION_PEPPER = randomBytes(48).toString("hex");

const send: ProviderTransport = async (url, key, body) => {
  assert.equal(url.pathname, "/v1/chat/completions");
  assert.equal(key, publicKey);
  const input = body as { model: string; stream: boolean };
  if (!input.stream) return Response.json({ choices: [{ message: { content: "fixture b" } }],
    usage: { prompt_tokens: 9, completion_tokens: 2 } });
  return wire(event({ choices: [{ delta: { content: `fixture a ${publicKey.slice(0, 10)}` } }] })
    + event({ choices: [{ delta: { content: publicKey.slice(10) }, finish_reason: "stop" }] })
    + event({ choices: [], usage: { prompt_tokens: 9, completion_tokens: 3 } }) + "data: [DONE]\n\n");
};

async function protocolChecks() {
  assert.ok(isPublicProviderAddress("8.8.8.8"));
  assert.ok(isPublicProviderAddress("2606:4700:4700::1111"));
  for (const address of ["127.0.0.1", "10.20.30.40", "169.254.169.254", "100.64.0.1", "::1", "fe80::1", "::ffff:8.8.8.8", "192.0.2.1"]) {
    assert.equal(isPublicProviderAddress(address), false);
  }
  const synthetic = { address: "198.18.0.14", family: 4 };
  const privateAddress = { address: "127.0.0.1", family: 4 };
  const publicAddress = { address: "8.8.8.8", family: 4 };
  const neverResolve = async () => { throw new Error("Unexpected fallback"); };
  assert.deepEqual(await selectProviderAddress("api.deepseek.com", [publicAddress], signal, neverResolve), publicAddress);
  assert.deepEqual(await selectProviderAddress("api.deepseek.com", [synthetic], signal, async (host) => {
    assert.equal(host, "api.deepseek.com");
    return [publicAddress];
  }), publicAddress);
  for (const [host, addresses] of [["partner.example", [synthetic]], ["api.deepseek.com", [privateAddress]],
    ["api.deepseek.com", [synthetic, privateAddress]]] as const) {
    await assert.rejects(selectProviderAddress(host, [...addresses], signal, neverResolve), expectError("AI_DNS_BLOCKED"));
  }
  await assert.rejects(selectProviderAddress("api.deepseek.com", [synthetic], signal, async () => [privateAddress]), expectError("AI_DNS_BLOCKED"));
  for (const baseUrl of ["http://api.openai.com", "https://api.openai.com:8080", "https://name@api.openai.com",
    "https://api.openai.com.example", "https://api.openai.com/other", "https://127.0.0.1"]) {
    assert.throws(() => providerTarget({ ...openai, baseUrl }), expectError("AI_TARGET_BLOCKED"));
  }
  process.env.STUDIO_AI_KEY_DEEPSEEK = randomBytes(24).toString("hex");
  for (const streaming of [false, true]) {
    const config = { ...openai, modelKey: "deepseek-flash", baseUrl: "https://api.deepseek.com",
      endpoint: "/chat/completions", secretRef: "STUDIO_AI_KEY_DEEPSEEK", streaming };
    const adapter = createProvider(config, async (url, key, payload) => {
      assert.equal(url.href, "https://api.deepseek.com/chat/completions");
      assert.equal(key, process.env.STUDIO_AI_KEY_DEEPSEEK);
      assert.deepEqual(payload, { model: config.modelKey, messages: [{ role: "user", content: "hello" }],
        max_tokens: 128, stream: streaming, thinking: { type: "disabled" },
        ...(streaming ? { stream_options: { include_usage: true } } : {}) });
      const usage = { prompt_tokens: 2, completion_tokens: 1 };
      return streaming ? wire(event({ choices: [{ delta: { content: "ready" } }] })
        + event({ choices: [], usage }) + "data: [DONE]\n\n")
        : Response.json({ choices: [{ message: { content: "ready" } }], usage });
    });
    const events = await Array.fromAsync(adapter.stream({ modelKey: config.modelKey, systemPrompt: "",
      messages: [{ role: "user", text: "hello" }], signal }));
    assert.equal(events.filter((entry) => entry.type === "text").map((entry) => entry.text).join(""), "ready");
    assert.ok(events.some((entry) => entry.type === "usage"));
  }
  const coze = { ...openai, baseUrl: "https://api.coze.cn", secretRef: "STUDIO_AI_KEY_COZE" };
  const fixtures: { config: ProviderConfig; path: string; response: () => Response }[] = [
    { config: { ...coze, driver: "coze_bot", endpoint: "/v3/chat", botId: "123456789" }, path: "/v3/chat",
      response: () => wire(event({ role: "assistant", type: "answer", content_type: "text", content: "hello" }, "conversation.message.delta")
        + event({ usage: { input_count: 3, output_count: 2 } }, "conversation.chat.completed") + "event: done\ndata: [DONE]\n\n") },
    { config: { ...coze, driver: "coze_workflow", endpoint: "/v1/workflow/run", workflowId: "123456789" }, path: "/v1/workflow/stream_run",
      response: () => wire(event({ content: "hello" }, "Message") + event({}, "Done")) },
    { config: { ...coze, driver: "coze_workflow", endpoint: "/v1/workflow/run", workflowId: "123456789", streaming: false }, path: "/v1/workflow/run",
      response: () => Response.json({ code: 0, data: JSON.stringify({ output: "hello" }) }) },
    { config: { ...openai, driver: "custom_http", endpoint: "/reply", baseUrl: "https://partner.example", secretRef: "STUDIO_AI_KEY_TEST_PARTNER",
      outputField: "answer.text" }, path: "/reply", response: () => wire(event({ answer: { text: "hello" } }) + "data: [DONE]\n\n") },
  ];
  for (const { config, path, response } of fixtures) {
    const adapter = createProvider(config, async (url) => { assert.equal(url.pathname, path); return response(); });
    await adapter.testConnection(signal);
  }
  await assert.rejects(createProvider(openai, async () => wire(event({ choices: [{ delta: { content: "断流" } }] }))).testConnection(signal),
    expectError("AI_PROVIDER_ERROR"));
  console.log("Provider transport contracts, stream truncation and destination policy: PASS");
}

async function databaseChecks() {
  const url = isolatedDatabaseUrl("STUDIO_TEST_DATABASE_URL");
  process.env.STUDIO_DATABASE_URL = url;
  await migrateStudio(url);
  const db = getStudioDatabase();
  const identity = async () => {
    const [user] = await db.insert(users).values({ identityProvider: "test", identitySubject: randomUUID(), displayName: "Isolated AI test" }).returning();
    return () => ({ userId: user.id, requestId: randomUUID() });
  };
  const actor = await identity();
  const other = await identity();
  await assert.rejects(beginGatewayChat(actor(), { message: "no provider" }, send), expectError("AI_NOT_CONFIGURED"));
  const { proof } = await checkProvider(actor(), openai, signal, send);
  await assert.rejects(saveProvider(actor(), { ...openai, temperature: 0.5 }, proof), expectError("AI_CONNECTION_TEST_REQUIRED"));
  await assert.rejects(saveProvider(other(), openai, proof), expectError("AI_CONNECTION_TEST_REQUIRED"));
  const a = await saveProvider(actor(), openai, proof);
  await changeProvider(actor(), a.id, a.version, "enable");
  await changeProvider(actor(), a.id, a.version + 1, "default");
  const attempts = await Promise.allSettled([1, 2].map(() => beginGatewayChat(actor(), { message: "first prompt" }, send)));
  const [reserved] = attempts.flatMap((result) => result.status === "fulfilled" ? [result.value] : []);
  assert.equal(attempts.filter((result) => result.status === "fulfilled").length, 1);
  for (const result of attempts) if (result.status === "rejected") assert.ok(expectError("AI_CONCURRENCY_LIMIT")(result.reason));
  const reply = await reserved.generate(signal, () => undefined);
  assert.equal(reply.text, "fixture a [已隐藏]");
  assert.equal(reply.outputTokens, 3);
  assert.equal((await readGatewaySession(actor(), reply.sessionId)).messages.length, 2);
  await assert.rejects(readGatewaySession(other(), reply.sessionId), expectError("AI_SESSION_NOT_FOUND"));

  const stopping = await beginGatewayChat(actor(), { message: "cancel", sessionId: reply.sessionId }, async (_url, _key, _input, abort) => {
    await new Promise((_, reject) => {
      if (abort.aborted) reject(abort.reason);
      else abort.addEventListener("abort", () => reject(abort.reason), { once: true });
    });
    throw new Error("unreachable");
  });
  const finishing = stopping.generate(signal, () => undefined);
  void finishing.catch(() => undefined);
  await assert.rejects(stopGatewayChat(other(), stopping.meta.requestId), expectError("AI_REQUEST_NOT_ACTIVE"));
  await stopGatewayChat(actor(), stopping.meta.requestId);
  await assert.rejects(finishing, expectError("AI_STOPPED"));
  const timeoutController = new AbortController();
  const timeoutId = setTimeout(() => timeoutController.abort(), 6000);
  const timeout = await beginGatewayChat(actor(), { message: "timeout" }, async (_url, _key, _data, abort) => {
    await new Promise((_, reject) => abort.addEventListener("abort", () => reject(abort.reason), { once: true }));
    throw new Error("unreachable");
  });
  try { await assert.rejects(timeout.generate(timeoutController.signal, () => undefined), expectError("AI_TIMEOUT")); }
  finally { clearTimeout(timeoutId); }
  await assert.rejects(beginGatewayChat(actor(), { message: "daily cap" }, send), expectError("AI_DAILY_LIMIT"));
  const proofB = (await checkProvider(actor(), second, signal, send)).proof;
  const b = await saveProvider(actor(), second, proofB);
  await changeProvider(actor(), b.id, b.version, "enable");
  await changeProvider(actor(), b.id, b.version + 1, "default");
  const routed = await beginGatewayChat(actor(), { message: "route B" }, send);
  assert.equal(routed.meta.model, second.modelKey);
  assert.equal((await routed.generate(signal, () => undefined)).text, "fixture b");
  const rows = await listProviders();
  assert.equal(rows.filter((row) => row.isDefault).length, 1);
  assert.equal(rows.find((row) => row.id === a.id)?.today, 3);
  assert.equal(rows.find((row) => row.id === a.id)?.failed, 2);
  assert.equal(rows.find((row) => row.id === a.id)?.measuredTokens, 12);
  assert.equal(JSON.stringify(rows).includes(publicKey), false);
  console.log("PostgreSQL connection proofs, concurrent quotas, session ownership, cancellation, timeout, default switch and usage: PASS");

  delete process.env.STUDIO_AI_CREDENTIAL_KEY;
  delete process.env.STUDIO_AI_KEY_OPENAI;
  const apiKey = randomBytes(24).toString("hex");
  const nextKey = randomBytes(24).toString("hex");
  const manual = { ...second, title: "Stored key", modelKey: "isolated-stored-key" };
  const verifyKey = (expected: string): ProviderTransport => async (_url, key) => {
    assert.equal(key, expected);
    return Response.json({ choices: [{ message: { content: "verified" } }] });
  };
  const probe = await checkProvider(actor(), manual, signal, verifyKey(apiKey), { apiKey });
  assert.equal(probe.reply, "verified");
  const initialProof = probe.proof;
  await assert.rejects(saveProvider(actor(), manual, initialProof, undefined, apiKey), expectError("AI_CREDENTIAL_STORAGE_UNAVAILABLE"));
  process.env.STUDIO_AI_CREDENTIAL_KEY = randomBytes(32).toString("base64");
  await assert.rejects(saveProvider(actor(), manual, initialProof, undefined, nextKey), expectError("AI_CONNECTION_TEST_REQUIRED"));
  const saved = await saveProvider(actor(), manual, initialProof, undefined, apiKey);
  const [stored] = await db.select().from(aiProviders).where(eq(aiProviders.id, saved.id));
  assert.ok(stored.encryptedApiKey);
  assert.ok(!JSON.stringify(stored).includes(apiKey));
  const summary = (await listProviders()).find((item) => item.id === saved.id);
  assert.ok(summary?.keyConfigured && summary.keyStored);
  assert.ok(!JSON.stringify(summary).includes(stored.encryptedApiKey));
  const edited = { ...manual, title: "Updated stored key" };
  const proofEdit = (await checkProvider(actor(), edited, signal, verifyKey(apiKey), { providerId: saved.id })).proof;
  const updated = await saveProvider(actor(), edited, proofEdit, saved);
  const proofRotate = (await checkProvider(actor(), edited, signal, verifyKey(nextKey), { providerId: saved.id, apiKey: nextKey })).proof;
  const rotated = await saveProvider(actor(), edited, proofRotate, updated, nextKey);
  await changeProvider(actor(), rotated.id, rotated.version, "enable");
  await changeProvider(actor(), rotated.id, rotated.version + 1, "default");
  const storedReply = await beginGatewayChat(actor(), { message: "stored key routing" }, verifyKey(nextKey));
  assert.equal((await storedReply.generate(signal, () => undefined)).text, "verified");
  console.log("Admin key encryption, proof binding, persistence, replacement and gateway routing: PASS");
}

async function main() {
  try { await protocolChecks(); await databaseChecks(); }
  finally { await closeStudioDatabase(); }
}
void main().catch((error) => { console.error(error); process.exitCode = 1; });
