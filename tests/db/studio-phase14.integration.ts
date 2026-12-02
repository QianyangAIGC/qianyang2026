import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { closeStudioDatabase, getStudioDatabase } from "../../src/db/studio/client";
import { isolatedDatabaseUrl } from "../../src/db/studio/isolated";
import { migrateStudio } from "../../src/db/studio/migrate";
import { aiModels, aiProviders, auditLogs, chatMessages, chatSessions, knowledgeChunks, knowledgeDocuments, mediaAssets, projects, users } from "../../src/db/studio/schema";
import { providerInput } from "../../src/features/ai-gateway/contracts";
import { profileFields } from "../../src/features/ai-profiles/contracts";
import { AppError } from "../../src/server/errors";
import { chatResponse } from "../../src/server/studio/ai/chat-response";
import { beginPublicBrief, beginPublicChat, stopGatewayChat } from "../../src/server/studio/ai/gateway";
import { changeProfile, createProfile } from "../../src/server/studio/ai/profiles";
import { publicAdvisorModes, relatedAdvisorCases } from "../../src/server/studio/ai/public-advisor";
import type { ProviderTransport } from "../../src/server/studio/ai/transport";
import { applySettingsRevision, readBrandSettings, readSettingsRevision, readSettingsWorkspace, saveSettingsDraft } from "../../src/server/studio/brand-settings";
import { saveKnowledgeBase, saveKnowledgeDocument } from "../../src/server/studio/knowledge/service";
import { changeLead, listLeads, submitLead } from "../../src/server/studio/leads";
import { limitPublic } from "../../src/server/studio/public-access";
import { purgeExpiredPublicData } from "../../src/server/studio/public-retention";
import { createSiteConfigService } from "../../src/server/studio/site-config";

const code = (expected: string) => (error: unknown) => error instanceof AppError && error.code === expected;

async function main() {
  const url = isolatedDatabaseUrl("STUDIO_TEST_DATABASE_URL");
  const live = process.argv.includes("--live");
  const liveModel = process.env.STUDIO_E2E_REAL_AI_MODEL;
  if (live && (!process.env.STUDIO_AI_KEY_OPENAI || !liveModel)) throw new Error("Live advisor verification requires an authorized model and key.");
  process.env.STUDIO_DATABASE_URL = url;
  if (!live) process.env.STUDIO_AI_KEY_OPENAI = randomBytes(32).toString("hex");
  await migrateStudio(url);
  const db = getStudioDatabase();
  const [user] = await db.insert(users).values({ identityProvider: "test", identitySubject: randomUUID(), displayName: "Phase 14" }).returning();
  const actor = () => ({ userId: user.id, requestId: randomUUID() });
  const browser = (visitorHash = "isolated-visitor") => ({ visitorHash, requestId: randomUUID() });
  const config = providerInput.parse({ title: "Phase 14", driver: "openai_compatible", baseUrl: "https://api.openai.com",
    endpoint: "/v1/chat/completions", secretRef: "STUDIO_AI_KEY_OPENAI", modelKey: live ? liveModel : "isolated-model",
    temperature: 1, maxTokens: live ? 1000 : 200, timeoutMs: 25_000, streaming: true, dailyLimit: 25, concurrency: 2 });
  const [provider] = await db.insert(aiProviders).values({ key: "phase14-provider", driver: config.driver, secretRef: config.secretRef,
    enabled: true, gatewayConfig: config }).returning();
  const [model] = await db.insert(aiModels).values({ providerId: provider.id, modelKey: config.modelKey, kind: "chat", enabled: true }).returning();

  async function reference(visibility: "public" | "private", excerpt: string) {
    const base = await saveKnowledgeBase(actor(), { key: `skyframe-${visibility}`, title: visibility, enabled: true, visibility, userIds: [user.id] });
    const [file] = await db.insert(mediaAssets).values({ kind: "document", provider: "local", bucket: "test", objectKey: randomUUID(),
      fileName: `${visibility}-fixture.txt`, mimeType: "text/plain", sizeBytes: BigInt(Buffer.byteLength(excerpt)), status: "ready", visibility: "private" }).returning();
    const doc = await saveKnowledgeDocument(actor(), { baseId: base.id, sourceAssetId: file.id, title: visibility, enabled: true,
      publicAuthorized: visibility === "public" });
    await db.insert(knowledgeChunks).values({ documentId: doc.id, version: 1, ordinal: 0, excerpt, terms: "skyframe" });
    await db.update(knowledgeDocuments).set({ indexedVersion: 1, indexState: "indexed" }).where(eq(knowledgeDocuments.id, doc.id));
    return base.id;
  }
  const publicBase = await reference("public", "Skyframe 的制作规范要求两轮镜头评审。");
  const internalBase = await reference("private", "Skyframe internal contract phrase mars-fox.");
  const fields = { ...profileFields.parse({}), name: "企业顾问验收", systemPrompt: "请说明已确认的镜头评审轮次。",
    modelId: model.id, iconId: null, examples: [], welcome: "您好", questions: ["Skyframe 有几轮评审？"], knowledgeIds: [publicBase, internalBase] };
  const visible = await createProfile(actor(), { ...fields, key: "phase14-public", publicMode: true });
  const hidden = await createProfile(actor(), { ...fields, key: "phase14-internal" });
  assert.deepEqual(await publicAdvisorModes(), []);
  await changeProfile(actor(), visible.id, { action: "publish", versionId: visible.versionId });
  await changeProfile(actor(), hidden.id, { action: "publish", versionId: hidden.versionId });
  assert.deepEqual(await publicAdvisorModes(), [{ key: "phase14-public", name: fields.name, englishName: "", welcome: "您好", questions: fields.questions }]);

  await db.insert(projects).values([
    { slug: "skyframe-public", title: "Skyframe 商业作品", status: "published", publishedAt: new Date(), publicAuthorized: true },
    { slug: "skyframe-nonpublic", title: "Skyframe 内部作品", status: "published", publishedAt: new Date() },
  ]);
  const message = "Skyframe 有几轮镜头评审？";
  const pagePath = "/projects/skyframe-public";
  const cases = await relatedAdvisorCases(message, pagePath);
  assert.deepEqual(cases.map(({ href }) => href), [pagePath]);
  let upstream: { question: string; previousQuestions?: string[]; page: { path: string }; references: { excerpt: string }[] };
  const fixture: ProviderTransport = async (_url, _key, raw) => {
    const payload = raw as { messages: { role: string; content: string }[] };
    upstream = JSON.parse(payload.messages[1].content);
    assert.equal(upstream.references.length, 1);
    assert.match(upstream.references[0].excerpt, /两轮镜头评审/);
    assert.doesNotMatch(JSON.stringify(payload), /mars-fox/);
    return new Response('data: {"choices":[{"delta":{"content":"两轮镜头评审 [1]"}}]}\n\ndata: [DONE]\n\n',
      { headers: { "Content-Type": "text/event-stream" } });
  };
  const transport = live ? undefined : fixture;
  await assert.rejects(beginPublicChat(browser(), { message, profileKey: "phase14-internal" }, transport), code("KNOWLEDGE_PROFILE_UNAVAILABLE"));
  const task = await beginPublicChat(browser(), { message, pagePath, profileKey: "phase14-public" }, transport);
  const response = await chatResponse(new Request("https://studio.example.test/api/v1/assistant"), task, cases);
  const stream = await response.text();
  for (const event of ["meta", "delta", "citations", "cases", "done"]) assert.ok(stream.includes(`event: ${event}\n`), event);
  assert.match(stream, /public-fixture.txt/);
  assert.match(stream, /\/projects\/skyframe-public/);
  assert.doesNotMatch(stream, /private-fixture|mars-fox|isolated-model|event: usage|systemPrompt/);
  if (live) {
    const answer = stream.split("\n\n").filter((event) => event.startsWith("event: delta"))
      .map((event) => JSON.parse(event.split("\n")[1].slice(6)).text).join("");
    assert.match(answer, /两轮|2\s*轮|二轮/);
    console.log("Live supplier grounding with authorized source and commercial case: PASS");
    return;
  }
  assert.equal(upstream!.page.path, pagePath);
  const sessionId = task.meta.sessionId;
  await assert.rejects(beginPublicChat(browser("other-browser"), { sessionId, profileKey: "phase14-public", message }, fixture), code("AI_SESSION_NOT_FOUND"));
  const stopped = await beginPublicChat(browser(), { sessionId, message, profileKey: "phase14-public" }, fixture);
  await assert.rejects(stopGatewayChat(browser("other-browser"), stopped.meta.requestId), code("AI_REQUEST_NOT_ACTIVE"));
  assert.deepEqual(await stopGatewayChat(browser(), stopped.meta.requestId), { stopped: true });
  await assert.rejects(stopped.generate(new AbortController().signal, () => {}), code("AI_STOPPED"));
  const followup = await beginPublicChat(browser(), { sessionId, message: "Skyframe 的评审呢？", profileKey: "phase14-public" }, fixture);
  await followup.generate(new AbortController().signal, () => {});
  assert.deepEqual(upstream!.previousQuestions, [message]);
  const retry = await beginPublicChat(browser(), { sessionId, message: "Skyframe 的评审呢？", profileKey: "phase14-public", regenerate: true }, fixture);
  await retry.generate(new AbortController().signal, () => {});
  assert.deepEqual(upstream!.previousQuestions, [message]);
  assert.equal((await db.select().from(chatMessages).where(eq(chatMessages.sessionId, sessionId))).length, 2);
  const ephemeral = await beginPublicBrief(browser(), { message, profileKey: "phase14-public" }, fixture);
  await ephemeral.generate(new AbortController().signal, () => {});
  assert.equal((await db.select().from(chatMessages).where(eq(chatMessages.sessionId, ephemeral.meta.sessionId))).length, 0);

  const lead = { submissionId: randomUUID(), organization: "Phase14 验收企业", contactName: "验收联系人", contact: "18005550199",
    requirement: "需要制作一条用于展会发布的企业宣传片。", projectType: "企业影片", budget: "待讨论", deliveryDate: "", summary: "企业影片简介", consent: true };
  await assert.rejects(submitLead(browser(), { ...lead, consent: false }));
  assert.deepEqual((await listLeads()).rows, []);
  const inserted = await Promise.all([submitLead(browser(), lead), submitLead(browser(), lead)]);
  assert.equal(inserted[0].id, inserted[1].id);
  const [entry] = (await listLeads()).rows;
  assert.equal(entry.phone, lead.contact);
  assert.equal(entry.summary, lead.summary);
  await changeLead(actor(), entry.id, "qualified", new Date(entry.updatedAt));
  await assert.rejects(changeLead(actor(), entry.id, "closed", new Date(entry.updatedAt)), code("LEAD_CONFLICT"));
  assert.equal((await listLeads("qualified")).rows[0].id, entry.id);
  const [logged] = await db.select().from(auditLogs).where(eq(auditLogs.entityId, entry.id));
  assert.deepEqual(logged.changes, { status: "qualified" });
  await db.update(chatSessions).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(chatSessions.id, sessionId));
  const purged = await purgeExpiredPublicData(db);
  assert.equal(purged.sessions, 1);
  assert.equal((await db.select().from(chatMessages).where(eq(chatMessages.sessionId, sessionId))).length, 0);
  assert.equal(purged.leads, 0);
  const rateChecks = await Promise.allSettled(Array.from({ length: 4 }, () => limitPublic(browser("rate-check"), "lead")));
  assert.equal(rateChecks.filter((result) => result.status === "fulfilled").length, 3);
  assert.equal(rateChecks.filter((result) => result.status === "rejected" && code("PUBLIC_RATE_LIMIT")(result.reason)).length, 1);
  const sunset = await purgeExpiredPublicData(db, new Date(Date.now() + 181 * 86_400_000));
  assert.equal(sunset.leads, 1);
  assert.equal((await listLeads()).rows.length, 0);

  const original = await readBrandSettings();
  const { id } = await saveSettingsDraft(actor(), { ...original, heroTitle: "Phase 14 Draft", presentation: { ...original.presentation, seoTitle: "验收首页" } });
  const site = createSiteConfigService(db);
  assert.equal((await site.getPublicConfig())?.heroTitle, original.heroTitle);
  assert.equal((await site.getPublicConfig(await readSettingsRevision(id)))?.heroTitle, "Phase 14 Draft");
  await applySettingsRevision(actor(), id, original.version, false);
  assert.equal((await site.getPublicConfig())?.presentation.seoTitle, "验收首页");
  const { live: latest, history } = await readSettingsWorkspace();
  await assert.rejects(applySettingsRevision(actor(), id, original.version, false), code("CONTENT_CHANGED"));
  await applySettingsRevision(actor(), history.at(-1)!.id, latest.version, true);
  assert.equal((await site.getPublicConfig())?.heroTitle, original.heroTitle);
  console.log("Public advisor, private data isolation, chat controls, lead persistence, retention, site previews and restore: PASS");
}

main().catch((error: unknown) => { console.error(error); process.exitCode = 1; }).finally(closeStudioDatabase);
