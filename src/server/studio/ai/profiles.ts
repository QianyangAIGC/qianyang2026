import "server-only";
import { and, asc, desc, eq, inArray, or, sql } from "drizzle-orm";
import { getStudioDatabase, type StudioDatabase } from "@/db/studio/client";
import { aiModels, aiProfileKnowledge, aiProfiles, aiProfileVersions, aiProviders, auditLogs, icons, knowledgeBaseAccess, knowledgeBases } from "@/db/studio/schema";
import { createProfileInput, draftInput, profileAction, profileFields, type ProfileDraft, type ProfileRevision, type ProfileSummary } from "@/features/ai-profiles/contracts";
import { isStudioIconName } from "@/lib/studio-icon-keys";
import { AppError } from "@/server/errors";
import type { StudioActor } from "../contracts";

type Tx = Parameters<Parameters<StudioDatabase["transaction"]>[0]>[0];
type Version = typeof aiProfileVersions.$inferSelect;
const missing = () => new AppError("AI_PROFILE_NOT_FOUND", 404, "回答范式或版本不存在。");
const conflict = () => new AppError("AI_PROFILE_CONFLICT", 409, "范式版本已更新，请重新打开并确认操作。");
export const dynamicPromptSupported = (driver: string) => driver === "openai_compatible";

function allowedKnowledge(actor: Pick<StudioActor, "userId">) {
  return and(eq(knowledgeBases.enabled, true), or(eq(knowledgeBases.visibility, "public"),
    sql`EXISTS (SELECT 1 FROM studio.knowledge_base_access WHERE ${knowledgeBaseAccess.baseId} = ${knowledgeBases.id}
      AND ${knowledgeBaseAccess.userId} = ${actor.userId})`));
}

export async function profileWorkspace(actor: Pick<StudioActor, "userId">) {
  const db = getStudioDatabase();
  const [profiles, models, bases, iconOptions] = await Promise.all([
    db.select({
      id: aiProfiles.id, key: aiProfiles.key, name: aiProfiles.name, enabled: aiProfiles.enabled,
      publishedVersion: sql<number | null>`max(${aiProfileVersions.version}) FILTER (WHERE ${aiProfileVersions.status} = 'published')`,
      latestVersion: sql<number | null>`max(${aiProfileVersions.version})`,
    }).from(aiProfiles).leftJoin(aiProfileVersions, eq(aiProfileVersions.profileId, aiProfiles.id))
      .groupBy(aiProfiles.id).orderBy(asc(aiProfiles.key)),
    db.select({ id: aiModels.id, name: aiModels.modelKey, driver: aiProviders.driver }).from(aiModels)
      .innerJoin(aiProviders, eq(aiModels.providerId, aiProviders.id)).where(and(eq(aiModels.kind, "chat"), eq(aiModels.enabled, true),
        eq(aiProviders.enabled, true), sql`${aiProviders.gatewayConfig}->>'modelKey' = ${aiModels.modelKey}`)).orderBy(asc(aiModels.modelKey)),
    db.select({ id: knowledgeBases.id, title: knowledgeBases.title, visibility: knowledgeBases.visibility }).from(knowledgeBases)
      .where(allowedKnowledge(actor)).orderBy(asc(knowledgeBases.title)),
    db.select({ id: icons.id, label: icons.label, key: icons.registryKey }).from(icons).where(eq(icons.enabled, true)).orderBy(asc(icons.label)),
  ]);
  return { profiles: profiles satisfies ProfileSummary[], models: models.map((model) => ({ ...model, supportsPrompt: dynamicPromptSupported(model.driver) })),
    bases, icons: iconOptions.flatMap((item) => isStudioIconName(item.key) ? [{ ...item, key: item.key }] : []) };
}

export function revisionFields(row: Version, name: string) {
  const { englishName, role, structure, style, welcome, questions, prohibitions, publicMode } =
    profileFields.parse(Object.fromEntries(Object.keys(profileFields.shape).map((key) => [key, row.responseFormat[key]]).filter(([, value]) => value !== undefined)));
  return { name: row.name ?? name, englishName, role, structure, style, welcome, questions, prohibitions, publicMode,
    systemPrompt: row.systemPrompt, examples: row.examples, modelId: row.modelId, iconId: row.iconId };
}

export async function getProfile(id: string) {
  const db = getStudioDatabase();
  const [profile] = await db.select().from(aiProfiles).where(eq(aiProfiles.id, id));
  if (!profile) throw missing();
  const revisions = await db.select().from(aiProfileVersions).where(eq(aiProfileVersions.profileId, id)).orderBy(desc(aiProfileVersions.version));
  const links = revisions.length ? await db.select().from(aiProfileKnowledge).where(inArray(aiProfileKnowledge.profileVersionId, revisions.map(({ id }) => id))) : [];
  return { ...profile, revisions: revisions.map((row): ProfileRevision => ({
    ...revisionFields(row, profile.name), id: row.id, version: row.version, status: row.status,
    publishedAt: row.publishedAt?.toISOString() ?? null, createdAt: row.createdAt.toISOString(), restoredFromId: row.restoredFromId,
    knowledgeIds: links.filter((item) => item.profileVersionId === row.id).map(({ knowledgeBaseId }) => knowledgeBaseId),
  })) };
}

async function validate(tx: Tx, actor: StudioActor, draft: ProfileDraft, publishing: boolean) {
  if (!draft.modelId && publishing) throw new AppError("AI_PROFILE_MODEL_REQUIRED", 422, "请先选择支持动态系统提示词的模型。");
  if (draft.modelId) {
    const [model] = await tx.select({ driver: aiProviders.driver, key: aiModels.modelKey, config: aiProviders.gatewayConfig }).from(aiModels)
      .innerJoin(aiProviders, eq(aiModels.providerId, aiProviders.id))
      .where(and(eq(aiModels.id, draft.modelId), eq(aiModels.kind, "chat"), eq(aiModels.enabled, true), eq(aiProviders.enabled, true)));
    if (!model || model.config?.modelKey !== model.key) throw new AppError("AI_PROFILE_MODEL_UNAVAILABLE", 422, "所选聊天模型不可用。");
    if (publishing && !dynamicPromptSupported(model.driver)) {
      throw new AppError("AI_PROFILE_DYNAMIC_UNSUPPORTED", 422, "此供应商尚未支持动态系统提示词，无法发布或试答。");
    }
  }
  if (draft.iconId) {
    const [icon] = await tx.select({ key: icons.registryKey }).from(icons).where(and(eq(icons.id, draft.iconId), eq(icons.enabled, true)));
    if (!icon || !isStudioIconName(icon.key)) throw new AppError("AI_PROFILE_ICON_UNAVAILABLE", 422, "所选图标不可用。");
  }
  if (draft.knowledgeIds.length) {
    const bases = await tx.select({ id: knowledgeBases.id }).from(knowledgeBases)
      .where(and(allowedKnowledge(actor), inArray(knowledgeBases.id, draft.knowledgeIds)));
    if (bases.length !== draft.knowledgeIds.length) throw new AppError("AI_PROFILE_KNOWLEDGE_FORBIDDEN", 422, "关联知识库已停用或当前账号未获授权。");
  }
}

async function insertVersion(tx: Tx, profileId: string, version: number, draft: ProfileDraft, restoredFromId?: string) {
  const { knowledgeIds, name, systemPrompt, modelId, iconId, examples, ...responseFormat } = draft;
  const [row] = await tx.insert(aiProfileVersions).values({ profileId, version, name, systemPrompt, modelId, iconId, examples, responseFormat, restoredFromId }).returning();
  if (knowledgeIds.length) await tx.insert(aiProfileKnowledge).values(knowledgeIds.map((knowledgeBaseId) => ({ profileVersionId: row.id, knowledgeBaseId })));
  return row;
}

async function audit(tx: Tx, actor: StudioActor, id: string, action: string, version: number) {
  await tx.insert(auditLogs).values({ entityType: "ai_profile", entityId: id, actorId: actor.userId, requestId: actor.requestId,
    action: `ai_profile.${action}`, changes: { version } });
}

async function lock(tx: Tx, id: string) {
  const [profile] = await tx.select().from(aiProfiles).where(eq(aiProfiles.id, id)).for("update");
  if (!profile) throw missing();
  return profile;
}

async function latest(tx: Tx, id: string) {
  const [row] = await tx.select({ id: aiProfileVersions.id, version: aiProfileVersions.version }).from(aiProfileVersions)
    .where(eq(aiProfileVersions.profileId, id)).orderBy(desc(aiProfileVersions.version)).limit(1);
  return row;
}

export async function createProfile(actor: StudioActor, raw: unknown) {
  const { key, ...draft } = createProfileInput.parse(raw);
  return getStudioDatabase().transaction(async (tx) => {
    await validate(tx, actor, draft, false);
    const [profile] = await tx.insert(aiProfiles).values({ name: draft.name, key }).returning();
    const row = await insertVersion(tx, profile.id, 1, draft);
    await audit(tx, actor, profile.id, "create", row.version);
    return { id: profile.id, versionId: row.id };
  });
}

export async function saveProfileDraft(actor: StudioActor, id: string, expectedLatest: number, raw: unknown) {
  const draft = draftInput.parse(raw);
  return getStudioDatabase().transaction(async (tx) => {
    const profile = await lock(tx, id);
    const previous = await latest(tx, id);
    if ((previous?.version ?? 0) !== expectedLatest) throw conflict();
    await validate(tx, actor, draft, false);
    const row = await insertVersion(tx, id, expectedLatest + 1, draft);
    if (!profile.enabled) await tx.update(aiProfiles).set({ name: draft.name, updatedAt: new Date() }).where(eq(aiProfiles.id, id));
    await audit(tx, actor, id, "save_draft", row.version);
    return { id, versionId: row.id };
  });
}

export async function changeProfile(actor: StudioActor, id: string, raw: unknown) {
  const action = profileAction.parse(raw);
  return getStudioDatabase().transaction(async (tx) => {
    const profile = await lock(tx, id);
    const [source] = await tx.select().from(aiProfileVersions).where(and(eq(aiProfileVersions.id, action.versionId), eq(aiProfileVersions.profileId, id)));
    if (!source) throw missing();
    if (action.action === "disable") {
      if (!profile.enabled || source.status !== "published") throw conflict();
      await tx.update(aiProfiles).set({ enabled: false, updatedAt: new Date() }).where(eq(aiProfiles.id, id));
      await audit(tx, actor, id, "disable", source.version);
      return { id, versionId: source.id };
    }
    const links = await tx.select().from(aiProfileKnowledge).where(eq(aiProfileKnowledge.profileVersionId, source.id));
    const draft = { ...revisionFields(source, profile.name), knowledgeIds: links.map(({ knowledgeBaseId }) => knowledgeBaseId) };
    await validate(tx, actor, draft, action.action !== "copy");
    if (action.action === "copy") {
      const [copy] = await tx.insert(aiProfiles).values({ name: action.name, key: action.key }).returning();
      const row = await insertVersion(tx, copy.id, 1, { ...draft, name: action.name });
      await audit(tx, actor, copy.id, "copy", row.version);
      return { id: copy.id, versionId: row.id };
    }
    const previous = await latest(tx, id);
    if (action.action === "publish" && (source.status === "hidden" || (source.status === "draft" && source.id !== previous?.id))) throw conflict();
    if (action.action === "rollback" && (!source.publishedAt || source.status !== "hidden")) throw conflict();
    const target = action.action === "rollback" ? await insertVersion(tx, id, (previous?.version ?? 0) + 1, draft, source.id) : source;
    const now = new Date();
    if (target.status !== "published") {
      await tx.update(aiProfileVersions).set({ status: "hidden", updatedAt: now })
        .where(and(eq(aiProfileVersions.profileId, id), eq(aiProfileVersions.status, "published")));
      await tx.update(aiProfileVersions).set({ status: "published", publishedAt: now, updatedAt: now }).where(eq(aiProfileVersions.id, target.id));
    }
    await tx.update(aiProfiles).set({ enabled: true, name: draft.name, updatedAt: now }).where(eq(aiProfiles.id, id));
    await audit(tx, actor, id, action.action, target.version);
    return { id, versionId: target.id };
  });
}
