import "server-only";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { and, asc, eq, gte, isNotNull, lt, sql } from "drizzle-orm";
import { getStudioDatabase } from "@/db/studio/client";
import { adminLoginLimits, aiGatewayRuns, aiModels, aiProviders, apiUsageLogs, auditLogs } from "@/db/studio/schema";
import { providerInput, type ProviderConfig, type ProviderRecord } from "@/features/ai-gateway/contracts";
import { AppError } from "@/server/errors";
import type { StudioActor } from "../contracts";
import { createProvider } from "./adapters";
import { encryptProviderKey, readProviderKey, requireProviderKey } from "./credentials";
import { providerTarget, type ProviderTransport } from "./transport";

const notFound = () => new AppError("AI_PROVIDER_NOT_FOUND", 404, "该网关供应商不存在。");
const versionConflict = () => new AppError("AI_CONFIG_CONFLICT", 409, "配置已更新，请重新打开编辑窗口。");
export const midnight = () => new Date(new Date().toISOString().slice(0, 10));

function signature(actor: StudioActor, config: ProviderConfig, expires: string, key: string, id?: string) {
  const pepper = process.env.STUDIO_SESSION_PEPPER;
  if (!pepper) throw new AppError("AI_NOT_CONFIGURED", 503, "网关配置暂不可用。");
  return createHmac("sha256", pepper).update(JSON.stringify([actor.userId, expires, config, id, key])).digest();
}

function assertVerified(actor: StudioActor, config: ProviderConfig, proof: string, key: string, id?: string) {
  const [expires, value] = proof.split(".");
  if (!/^\d{13}$/.test(expires ?? "") || !/^[0-9a-f]{64}$/.test(value ?? "") ||
    Number(expires) < Date.now() || !timingSafeEqual(Buffer.from(value, "hex"), signature(actor, config, expires, key, id))) {
    throw new AppError("AI_CONNECTION_TEST_REQUIRED", 422, "请对当前配置重新执行连接测试。");
  }
}

export async function checkProvider(actor: StudioActor, raw: unknown, requestSignal: AbortSignal, transport?: ProviderTransport,
  credentials?: { apiKey?: string; providerId?: string }) {
  const config = providerInput.parse(raw);
  providerTarget(config);
  const id = credentials?.providerId;
  const db = getStudioDatabase();
  const [stored] = id ? await db.select({ id: aiProviders.id, encryptedApiKey: aiProviders.encryptedApiKey })
    .from(aiProviders).where(and(eq(aiProviders.id, id), isNotNull(aiProviders.gatewayConfig))) : [];
  if (id && !stored) throw notFound();
  const key = requireProviderKey(credentials?.apiKey ?? readProviderKey(config, stored));
  const adapter = createProvider(config, transport, key);
  await db.transaction(async (tx) => {
    const windowStart = new Date(Math.floor(Date.now() / 60_000) * 60_000);
    const [limit] = await tx.insert(adminLoginLimits).values({ scope: `ai-probe:${actor.userId}`, windowStart, attempts: 1 })
      .onConflictDoUpdate({ target: [adminLoginLimits.scope, adminLoginLimits.windowStart],
        set: { attempts: sql`${adminLoginLimits.attempts} + 1` }, setWhere: lt(adminLoginLimits.attempts, 8) }).returning();
    if (!limit) throw new AppError("AI_TEST_LIMIT", 429, "连接测试过于频繁，请稍后重试。");
    await tx.insert(auditLogs).values({ actorId: actor.userId, requestId: actor.requestId,
      action: "ai.gateway_probe", entityType: "ai_connection_test", entityId: actor.requestId, changes: { driver: config.driver } });
  });
  const timed = AbortSignal.timeout(config.timeoutMs);
  let reply: string;
  try { reply = await adapter.testConnection(AbortSignal.any([requestSignal, timed])); }
  catch (error) {
    if (timed.aborted) throw new AppError("AI_TIMEOUT", 504, "连接测试超时。");
    if (error instanceof AppError) throw error;
    throw new AppError("AI_PROVIDER_ERROR", 502, "连接测试失败，未确认供应商可响应。");
  }
  const expires = String(Date.now() + 10 * 60_000);
  return { proof: `${expires}.${signature(actor, config, expires, key, id).toString("hex")}`, reply };
}

export async function listProviders(): Promise<ProviderRecord[]> {
  const db = getStudioDatabase();
  const date = midnight();
  const [rows, daily, usage] = await Promise.all([
    db.select().from(aiProviders).where(isNotNull(aiProviders.gatewayConfig)).orderBy(asc(aiProviders.createdAt)),
    db.select({ id: aiGatewayRuns.providerId, count: sql<number>`count(*)::int` }).from(aiGatewayRuns)
      .where(gte(aiGatewayRuns.createdAt, date)).groupBy(aiGatewayRuns.providerId),
    db.select({ id: aiModels.providerId,
      success: sql<number>`count(*) filter (where ${apiUsageLogs.outcome} = 'completed')::int`,
      failed: sql<number>`count(*) filter (where ${apiUsageLogs.outcome} <> 'completed')::int`,
      tokens: sql<number>`coalesce(sum(${apiUsageLogs.inputTokens} + ${apiUsageLogs.outputTokens}) filter (where ${apiUsageLogs.usageReported}), 0)::float8`,
    }).from(apiUsageLogs).innerJoin(aiModels, eq(aiModels.id, apiUsageLogs.modelId)).innerJoin(aiGatewayRuns, eq(aiGatewayRuns.id, apiUsageLogs.requestId))
      .where(gte(aiGatewayRuns.createdAt, date)).groupBy(aiModels.providerId),
  ]);
  const dailyById = new Map(daily.map((item) => [item.id, item.count]));
  const usageById = new Map(usage.map((item) => [item.id, item]));
  return rows.map((row) => {
    const config = providerInput.parse(row.gatewayConfig);
    const count = usageById.get(row.id);
    let keyConfigured = false;
    try { keyConfigured = !!readProviderKey(config, row); }
    catch (error) { if (!(error instanceof AppError)) throw error; }
    return { id: row.id, enabled: row.enabled, version: row.gatewayVersion, isDefault: row.gatewayDefault,
      config, keyConfigured, keyStored: !!row.encryptedApiKey, lastVerified: row.gatewayVerifiedAt?.toISOString() ?? "",
      today: dailyById.get(row.id) ?? 0, success: count?.success ?? 0, failed: count?.failed ?? 0, measuredTokens: count?.tokens ?? 0 };
  });
}

export async function saveProvider(actor: StudioActor, raw: unknown, proof: string, existing?: { id: string; version: number }, apiKey?: string) {
  const config = providerInput.parse(raw);
  providerTarget(config);
  return getStudioDatabase().transaction(async (tx) => {
    const [stored] = existing ? await tx.select({ id: aiProviders.id, encryptedApiKey: aiProviders.encryptedApiKey })
      .from(aiProviders).where(and(eq(aiProviders.id, existing.id), eq(aiProviders.gatewayVersion, existing.version),
        isNotNull(aiProviders.gatewayConfig))).for("update") : [];
    if (existing && !stored) throw versionConflict();
    const key = requireProviderKey(apiKey ?? readProviderKey(config, stored));
    assertVerified(actor, config, proof, key, existing?.id);
    const id = existing?.id ?? randomUUID();
    const encryptedApiKey = apiKey ? encryptProviderKey(id, config, apiKey) : stored?.encryptedApiKey;
    const now = new Date();
    const fields = { driver: config.driver, baseUrl: new URL(config.baseUrl).origin, secretRef: config.secretRef,
      gatewayConfig: config, gatewayVerifiedAt: now, updatedAt: now, encryptedApiKey };
    const [provider] = existing ? await tx.update(aiProviders).set({ ...fields, gatewayVersion: existing.version + 1 })
      .where(and(eq(aiProviders.id, existing.id), eq(aiProviders.gatewayVersion, existing.version), isNotNull(aiProviders.gatewayConfig))).returning()
      : await tx.insert(aiProviders).values({ id, key: `gateway-${id}`, ...fields }).returning();
    if (!provider) throw versionConflict();
    await tx.insert(aiModels).values({ providerId: provider.id, modelKey: config.modelKey, kind: "chat", enabled: provider.enabled })
      .onConflictDoUpdate({ target: [aiModels.providerId, aiModels.modelKey, aiModels.kind], set: { enabled: provider.enabled, updatedAt: now } });
    await tx.insert(auditLogs).values({ actorId: actor.userId, requestId: actor.requestId,
      entityType: "ai_provider", entityId: provider.id, action: existing ? "ai.gateway_edit" : "ai.gateway_create",
      changes: { driver: config.driver, keyUpdated: !!apiKey } });
    return { id: provider.id, version: provider.gatewayVersion };
  });
}

export async function changeProvider(actor: StudioActor, id: string, version: number, action: "enable" | "disable" | "default") {
  return getStudioDatabase().transaction(async (tx) => {
    // Default changes can span two provider rows, so serialize them before taking any row locks.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('studio-ai-gateway-default'))`);
    const [provider] = await tx.select().from(aiProviders).where(and(eq(aiProviders.id, id), isNotNull(aiProviders.gatewayConfig))).for("update");
    if (!provider) throw notFound();
    if (provider.gatewayVersion !== version) throw versionConflict();
    const config = providerInput.parse(provider.gatewayConfig);
    if (action !== "disable") {
      providerTarget(config);
      requireProviderKey(readProviderKey(config, provider));
    }
    if (action === "default" && !provider.enabled) throw new AppError("AI_PROVIDER_DISABLED", 422, "请先启用该供应商。");
    const now = new Date();
    if (action === "default" && !provider.gatewayDefault) {
      await tx.update(aiProviders).set({ gatewayDefault: false, gatewayVersion: sql`${aiProviders.gatewayVersion} + 1`, updatedAt: now })
        .where(eq(aiProviders.gatewayDefault, true));
    }
    const enabled = action !== "disable";
    const versionAfter = provider.gatewayVersion + 1;
    await tx.update(aiProviders).set({ enabled, gatewayDefault: action === "default" || (enabled && provider.gatewayDefault),
      gatewayVersion: versionAfter, updatedAt: now }).where(eq(aiProviders.id, id));
    await tx.update(aiModels).set({ enabled, updatedAt: now }).where(and(eq(aiModels.providerId, id), eq(aiModels.modelKey, config.modelKey), eq(aiModels.kind, "chat")));
    await tx.insert(auditLogs).values({ actorId: actor.userId, requestId: actor.requestId,
      entityType: "ai_provider", entityId: id, action: `ai.gateway_${action}` });
    return { version: versionAfter };
  });
}
