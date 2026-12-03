import "server-only";
import { and, desc, eq, gt, gte, isNull, sql } from "drizzle-orm";
import { getStudioDatabase } from "@/db/studio/client";
import { aiGatewayRuns, aiModels, aiProfiles, aiProfileVersions, aiProviders, apiUsageLogs, chatMessages, chatSessions } from "@/db/studio/schema";
import { chatInput, providerInput, type GatewayReply } from "@/features/ai-gateway/contracts";
import { AppError } from "@/server/errors";
import type { AIGateway, StudioActor } from "../contracts";
import { createProvider } from "./adapters";
import { readProviderKey } from "./credentials";
import { checkProvider, midnight } from "./providers";
import { upstreamFailure, type ProviderTransport } from "./transport";
import { knowledgeGrounding } from "../knowledge/grounding";
import { dynamicPromptSupported } from "./profiles";
import type { VisitorActor } from "../public-access";

type ChatActor = StudioActor | VisitorActor;
const visitor = (actor: ChatActor): actor is VisitorActor => "visitorHash" in actor;

const sessionMissing = () => new AppError("AI_SESSION_NOT_FOUND", 404, "会话不存在、已过期或无访问权限。");
const unavailable = () => new AppError("AI_NOT_CONFIGURED", 503, "尚未配置并启用默认 AI 模型。");
const cancelled = () => new AppError("AI_STOPPED", 409, "生成已停止。");

function owned(actor: StudioActor, sessionId: string) {
  return and(eq(chatSessions.id, sessionId), eq(chatSessions.userId, actor.userId),
    isNull(chatSessions.profileVersionId), gt(chatSessions.expiresAt, new Date()));
}

export async function readGatewaySession(actor: StudioActor, id: string) {
  const db = getStudioDatabase();
  const [session] = await db.select({ id: chatSessions.id, expiresAt: chatSessions.expiresAt }).from(chatSessions).where(owned(actor, id));
  if (!session) throw sessionMissing();
  const messages = await db.select({ role: chatMessages.role, text: chatMessages.body }).from(chatMessages)
    .where(eq(chatMessages.sessionId, id)).orderBy(desc(chatMessages.sequence)).limit(20);
  return { ...session, messages: messages.reverse() };
}

export async function stopGatewayChat(actor: ChatActor, id: string) {
  const db = getStudioDatabase();
  const models = db.select({ id: chatSessions.id }).from(chatSessions)
    .where(visitor(actor) ? eq(chatSessions.visitorHash, actor.visitorHash) : eq(chatSessions.userId, actor.userId));
  const [row] = await db.update(aiGatewayRuns).set({ stopRequested: true, updatedAt: new Date() })
    .where(and(eq(aiGatewayRuns.id, id), sql`${aiGatewayRuns.sessionId} in (${models})`,
      eq(aiGatewayRuns.status, "running"), gt(aiGatewayRuns.leaseUntil, new Date()))).returning({ id: aiGatewayRuns.id });
  if (!row) throw new AppError("AI_REQUEST_NOT_ACTIVE", 404, "当前没有这条可停止的生成请求。");
  return { stopped: true };
}

export function beginGatewayChat(actor: StudioActor, raw: unknown, transport?: ProviderTransport) {
  return begin(actor, raw, transport);
}

export function beginProfilePreview(actor: StudioActor, profileId: string, versionId: string, raw: unknown, transport?: ProviderTransport) {
  return begin(actor, raw, transport, { profileId, versionId });
}

export function beginPublicChat(actor: VisitorActor, raw: unknown, transport?: ProviderTransport) {
  return begin(actor, raw, transport);
}

export function beginPublicBrief(actor: VisitorActor, raw: unknown, transport?: ProviderTransport) {
  return begin(actor, raw, transport, undefined, true);
}

async function begin(actor: ChatActor, raw: unknown, transport?: ProviderTransport,
  preview?: { profileId: string; versionId: string }, ephemeral = false) {
  const input = chatInput.parse(raw);
  const db = getStudioDatabase();
  const guest = visitor(actor);
  if (guest && !input.profileKey) throw new AppError("AI_PROFILE_REQUIRED", 422, "请选择已公开发布的范式。");
  const grounding = input.profileKey || preview ? await knowledgeGrounding({ profileKey: input.profileKey ?? "", query: input.message,
    pagePath: input.pagePath, allowEmpty: true, preview, scope: guest ? { type: "public" } : { type: "internal", userId: actor.userId },
    signal: AbortSignal.timeout(5000) }) : null;
  if (grounding && !grounding.profile.modelId) throw new AppError("AI_PROFILE_MODEL_REQUIRED", 422, "请先选择聊天模型并保存范式。");
  const selected = await db.transaction(async (tx) => {
    const profileModelId = grounding?.profile.modelId;
    if (grounding && !preview) {
      const [current] = await tx.select({ id: aiProfileVersions.id }).from(aiProfiles)
        .innerJoin(aiProfileVersions, eq(aiProfileVersions.profileId, aiProfiles.id))
        .where(and(eq(aiProfiles.id, grounding.profile.profileId), eq(aiProfiles.enabled, true),
          eq(aiProfileVersions.status, "published"), eq(aiProfileVersions.id, grounding.profile.id))).for("share");
      if (!current) throw new AppError("AI_PROFILE_CHANGED", 409, "回答范式已更新，请重新发送问题。");
    }
    const providerForModel = tx.select({ id: aiModels.providerId }).from(aiModels).where(eq(aiModels.id, profileModelId ?? actor.requestId));
    const [provider] = await tx.select().from(aiProviders)
      .where(and(profileModelId ? sql`${aiProviders.id} in (${providerForModel})` : eq(aiProviders.gatewayDefault, true),
        eq(aiProviders.enabled, true))).for("update");
    if (!provider?.gatewayConfig) throw unavailable();
    const config = providerInput.parse(provider.gatewayConfig);
    const [model] = await tx.select({ id: aiModels.id }).from(aiModels).where(and(eq(aiModels.providerId, provider.id),
      eq(aiModels.modelKey, config.modelKey), eq(aiModels.kind, "chat"), eq(aiModels.enabled, true),
      profileModelId ? eq(aiModels.id, profileModelId) : undefined));
    if (!model) throw unavailable();
    if (grounding && !dynamicPromptSupported(config.driver)) {
      throw new AppError("AI_PROFILE_DYNAMIC_UNSUPPORTED", 422, "此供应商尚未支持动态系统提示词。");
    }
    const adapter = createProvider(config, transport, readProviderKey(config, provider));
    const now = new Date();
    const [running] = await tx.select({ value: sql<number>`count(*)::int` }).from(aiGatewayRuns).where(and(
      eq(aiGatewayRuns.providerId, provider.id), eq(aiGatewayRuns.status, "running"), gt(aiGatewayRuns.leaseUntil, now)));
    if (running.value >= config.concurrency) throw new AppError("AI_CONCURRENCY_LIMIT", 429, "当前生成已达并发上限，请稍后重试。");
    const [today] = await tx.select({ value: sql<number>`count(*)::int` }).from(aiGatewayRuns).where(and(
      eq(aiGatewayRuns.providerId, provider.id), gte(aiGatewayRuns.createdAt, midnight())));
    if (today.value >= config.dailyLimit) throw new AppError("AI_DAILY_LIMIT", 429, "当前供应商已用完今日调用额度。");
    let session: { id: string; profileVersionId: string | null } | undefined;
    if (input.sessionId && !preview && !ephemeral) {
      const profileVersions = tx.select({ id: aiProfileVersions.id }).from(aiProfileVersions)
        .where(eq(aiProfileVersions.profileId, grounding?.profile.profileId ?? actor.requestId));
      [session] = await tx.select({ id: chatSessions.id, profileVersionId: chatSessions.profileVersionId }).from(chatSessions)
        .where(grounding ? and(eq(chatSessions.id, input.sessionId), guest ? eq(chatSessions.visitorHash, actor.visitorHash) : eq(chatSessions.userId, actor.userId),
          gt(chatSessions.expiresAt, now), sql`${chatSessions.profileVersionId} in (${profileVersions})`) : guest ? sql`false` : owned(actor, input.sessionId)).for("update");
      if (!session) throw sessionMissing();
      if (grounding && session.profileVersionId !== grounding.profile.id) session = undefined;
    }
    if (!session) [session] = await tx.insert(chatSessions).values({ ...(guest ? { visitorHash: actor.visitorHash } : { userId: actor.userId }),
      profileVersionId: grounding?.profile.id,
      expiresAt: new Date(now.getTime() + 24 * 60 * 60_000) }).returning({ id: chatSessions.id, profileVersionId: chatSessions.profileVersionId });
    const [active] = await tx.select({ id: aiGatewayRuns.id }).from(aiGatewayRuns).where(and(eq(aiGatewayRuns.sessionId, session.id),
      eq(aiGatewayRuns.status, "running"), gt(aiGatewayRuns.leaseUntil, now))).limit(1);
    if (active) throw new AppError("AI_SESSION_BUSY", 409, "当前会话已有生成任务。");
    const history = await tx.select({ role: chatMessages.role, text: chatMessages.body, sequence: chatMessages.sequence }).from(chatMessages)
      .where(eq(chatMessages.sessionId, session.id)).orderBy(desc(chatMessages.sequence)).limit(10);
    await tx.insert(aiGatewayRuns).values({ id: actor.requestId, providerId: provider.id, modelId: model.id, sessionId: session.id,
      leaseUntil: new Date(now.getTime() + config.timeoutMs + 10_000) });
    return { config, adapter, modelId: model.id, sessionId: session.id, history };
  });
  const { config, adapter, modelId, sessionId, history } = selected;
  const meta = { requestId: actor.requestId, sessionId, model: config.modelKey, ...(grounding ? { profileVersion: grounding.profile.version } : {}) };
  const sequence = (history[0]?.sequence ?? -1) + 1;

  async function generate(signal: AbortSignal, onText: (text: string) => void): Promise<GatewayReply> {
    const started = Date.now();
    const timed = AbortSignal.timeout(config.timeoutMs);
    const stop = new AbortController();
    const active = AbortSignal.any([signal, timed, stop.signal]);
    let queryInProgress = false;
    const watcher = setInterval(() => {
      if (queryInProgress) return;
      queryInProgress = true;
      void db.select({ stopped: aiGatewayRuns.stopRequested }).from(aiGatewayRuns).where(eq(aiGatewayRuns.id, meta.requestId))
        .then(([row]) => { if (row?.stopped) stop.abort(cancelled()); })
        .catch(() => stop.abort(upstreamFailure())).finally(() => { queryInProgress = false; });
    }, 750);
    watcher.unref();
    let output = "";
    let outcome = "failed";
    let inputTokens: number | null = null, outputTokens: number | null = null;
    try {
      const prior = [...history].reverse().map(({ role, text }) => ({ role, text: text.slice(0, 2000) }));
      if (grounding && input.regenerate && prior.at(-1)?.text === input.message) prior.pop();
      const messages = grounding ? [{ role: "user" as const, text: prior.length ? grounding.withHistory(prior.map(({ text }) => text)) : grounding.userContent }]
        : [...prior, { role: "user" as const, text: input.message }];
      const maxChars = Math.min(16_384, config.maxTokens * 4);
      for await (const piece of adapter.stream({ modelKey: config.modelKey, systemPrompt: grounding?.systemPrompt ?? "", messages,
        signal: active, userId: guest ? undefined : actor.userId })) {
        active.throwIfAborted();
        if (piece.type === "usage") { ({ inputTokens, outputTokens } = piece); continue; }
        const remaining = maxChars - output.length;
        if (remaining <= 0) continue;
        const next = piece.text.slice(0, remaining);
        output += next;
        onText(next);
      }
      active.throwIfAborted();
      if (!output.trim()) throw upstreamFailure();
      outcome = "completed";
    } catch (error) {
      if (signal.aborted || (stop.signal.reason instanceof AppError && stop.signal.reason.code === "AI_STOPPED")) {
        outcome = "stopped"; throw cancelled();
      }
      if (timed.aborted) { outcome = "timeout"; throw new AppError("AI_TIMEOUT", 504, "供应商生成超时。"); }
      if (error instanceof AppError) throw error;
      throw upstreamFailure();
    } finally {
      clearInterval(watcher);
      await db.transaction(async (tx) => {
        const [run] = await tx.select({ stopRequested: aiGatewayRuns.stopRequested }).from(aiGatewayRuns)
          .where(eq(aiGatewayRuns.id, meta.requestId)).for("update");
        if (run?.stopRequested && outcome === "completed") outcome = "stopped";
        if (outcome === "completed" && !ephemeral && !preview && (!input.regenerate || history[0]?.text !== input.message)) await tx.insert(chatMessages).values([
          { sessionId, sequence, role: "user", body: input.message },
          ...(!grounding ? [{ sessionId, sequence: sequence + 1, role: "assistant" as const, body: output }] : []),
        ]);
        await tx.update(aiGatewayRuns).set({ status: outcome, updatedAt: new Date() }).where(eq(aiGatewayRuns.id, meta.requestId));
        await tx.insert(apiUsageLogs).values({ requestId: meta.requestId, modelId, chatSessionId: sessionId, outcome,
          inputTokens: inputTokens ?? 0, outputTokens: outputTokens ?? 0, usageReported: inputTokens !== null && outputTokens !== null,
          elapsedMs: Date.now() - started });
      });
    }
    if (outcome === "stopped") throw cancelled();
    return { ...meta, text: output, inputTokens, outputTokens, ...(grounding ? { citations: grounding.citations } : {}) };
  }
  return { meta, streaming: config.streaming, generate };
}

export const aiGateway: AIGateway = {
  beginChat: beginGatewayChat, readSession: readGatewaySession, stopChat: stopGatewayChat,
  testConnection: (actor, config, signal, credentials) => checkProvider(actor, config, signal, undefined, credentials),
};
