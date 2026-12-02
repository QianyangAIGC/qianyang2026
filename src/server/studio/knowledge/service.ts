import "server-only";
import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { getStudioDatabase, type StudioDatabase } from "@/db/studio/client";
import { auditLogs, knowledgeBaseAccess, knowledgeBases, knowledgeDocuments, knowledgeDocumentVersions, knowledgeJobs, mediaAssets, users } from "@/db/studio/schema";
import { knowledgeBaseInput, knowledgeDocumentInput, knowledgeMaximumBytes, type KnowledgeBaseRecord, type KnowledgeDocumentRecord,
  type KnowledgeRevision } from "@/features/knowledge/contracts";
import { AppError } from "@/server/errors";
import type { StudioActor } from "../contracts";

type Tx = Parameters<Parameters<StudioDatabase["transaction"]>[0]>[0];
export const missing = () => new AppError("KNOWLEDGE_NOT_FOUND", 404, "知识库或文档不存在。");
const conflict = () => new AppError("KNOWLEDGE_VERSION_CONFLICT", 409, "配置已更新，请刷新后重试。");
const knownFormats = ["application/pdf", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "text/plain", "text/markdown"];

export async function listKnowledge(baseId?: string) {
  const db = getStudioDatabase();
  const [bases, access, accounts, documents] = await Promise.all([
    db.select().from(knowledgeBases).orderBy(asc(knowledgeBases.title)),
    db.select().from(knowledgeBaseAccess),
    db.select({ id: users.id, name: users.displayName }).from(users).where(isNull(users.disabledAt)).orderBy(asc(users.displayName)),
    db.select({
      id: knowledgeDocuments.id, title: knowledgeDocuments.title, baseId: knowledgeDocuments.knowledgeBaseId, enabled: knowledgeDocuments.enabled,
      sourceAssetId: knowledgeDocuments.sourceAssetId, publicAuthorized: knowledgeDocuments.publicAuthorized, version: knowledgeDocuments.version,
      indexedVersion: knowledgeDocuments.indexedVersion, stateVersion: knowledgeDocuments.stateVersion, state: knowledgeDocuments.indexState,
      progress: knowledgeDocuments.progress, failure: knowledgeDocuments.failure, fileName: mediaAssets.fileName,
      remoteDocumentId: knowledgeDocumentVersions.remoteDocumentId,
    }).from(knowledgeDocuments).innerJoin(mediaAssets, eq(mediaAssets.id, knowledgeDocuments.sourceAssetId))
      .leftJoin(knowledgeDocumentVersions, and(eq(knowledgeDocumentVersions.documentId, knowledgeDocuments.id),
        eq(knowledgeDocumentVersions.version, knowledgeDocuments.version)))
      .where(and(baseId ? eq(knowledgeDocuments.knowledgeBaseId, baseId) : undefined,
        isNull(knowledgeDocuments.deletedAt) /* Completed deletions retain administrative version records. */))
      .orderBy(desc(knowledgeDocuments.updatedAt)).limit(200),
  ]);
  const assignments = new Map<string, string[]>();
  for (const grant of access) {
    const assigned = assignments.get(grant.baseId) ?? [];
    assigned.push(grant.userId);
    assignments.set(grant.baseId, assigned);
  }
  return { bases: bases.map((base): KnowledgeBaseRecord => ({ id: base.id, title: base.title, key: base.key, enabled: base.enabled,
    version: base.version, visibility: base.visibility, userIds: assignments.get(base.id) ?? [] })),
    documents: documents satisfies KnowledgeDocumentRecord[], accounts };
}

function audit(tx: Tx, actor: StudioActor, entityType: "knowledge_base" | "knowledge_document", id: string, action: string) {
  return tx.insert(auditLogs).values({ entityType, entityId: id, actorId: actor.userId, requestId: actor.requestId,
    action: `${entityType}.${action}` });
}

export async function saveKnowledgeBase(actor: StudioActor, raw: unknown, existing?: { id: string; version: number }) {
  const { userIds, ...settings } = knowledgeBaseInput.parse(raw);
  return getStudioDatabase().transaction(async (tx) => {
    if (userIds.length) {
      const available = await tx.select({ id: users.id }).from(users).where(and(inArray(users.id, userIds), isNull(users.disabledAt)));
      if (available.length !== userIds.length) throw new AppError("KNOWLEDGE_INVALID_ACCOUNT", 422, "授权列表含已停用或不存在的账号。");
    }
    const [row] = existing ? await tx.update(knowledgeBases).set({ ...settings, version: existing.version + 1, updatedAt: new Date() })
      .where(and(eq(knowledgeBases.id, existing.id), eq(knowledgeBases.version, existing.version))).returning()
      : await tx.insert(knowledgeBases).values(settings).returning();
    if (!row) throw conflict();
    await tx.delete(knowledgeBaseAccess).where(eq(knowledgeBaseAccess.baseId, row.id));
    if (userIds.length) await tx.insert(knowledgeBaseAccess).values(userIds.map((userId) => ({ baseId: row.id, userId })));
    await audit(tx, actor, "knowledge_base", row.id, existing ? "update" : "create");
    return { id: row.id, version: row.version };
  });
}

async function lockDocument(tx: Tx, id: string, version: number) {
  const [row] = await tx.select().from(knowledgeDocuments).where(eq(knowledgeDocuments.id, id)).for("update");
  if (!row || row.deletedAt) throw missing();
  if (row.stateVersion !== version) throw conflict();
  return row;
}

async function schedule(tx: Tx, documentId: string, version: number, mode: "index" | "reindex" | "remove") {
  await tx.update(knowledgeJobs).set({ status: "cancelled", updatedAt: new Date() })
    .where(and(eq(knowledgeJobs.documentId, documentId), inArray(knowledgeJobs.status, ["queued", "running"])));
  await tx.insert(knowledgeJobs).values({ documentId, documentVersion: version, kind: mode, idempotencyKey: randomUUID() });
}

export async function saveKnowledgeDocument(actor: StudioActor, raw: unknown, existing?: { id: string; version: number }) {
  const { baseId, sourceAssetId, title, enabled, publicAuthorized } = knowledgeDocumentInput.parse(raw);
  return getStudioDatabase().transaction(async (tx) => {
    const prior = existing ? await lockDocument(tx, existing.id, existing.version) : null;
    if (prior?.indexState === "deleting") throw conflict();
    const [base] = await tx.select().from(knowledgeBases).where(eq(knowledgeBases.id, baseId)).for("share");
    if (!base) throw missing();
    if (publicAuthorized && base.visibility !== "public") {
      throw new AppError("KNOWLEDGE_PRIVATE_BASE", 422, "只有公开知识库可以授权对外引用文档。");
    }
    const [asset] = await tx.select().from(mediaAssets).where(and(eq(mediaAssets.id, sourceAssetId), eq(mediaAssets.kind, "document"),
      eq(mediaAssets.status, "ready"), eq(mediaAssets.visibility, "private"), isNull(mediaAssets.deletedAt))).for("share");
    if (!asset || !knownFormats.includes(asset.mimeType) || Number(asset.sizeBytes) > knowledgeMaximumBytes) {
      throw new AppError("KNOWLEDGE_INVALID_FILE", 422, "请选择 16 MiB 以内的私有 PDF、DOCX、TXT 或 Markdown。");
    }
    const version = (prior?.version ?? 0) + 1;
    const canKeep = enabled && prior?.enabled && prior.knowledgeBaseId === baseId && prior.publicAuthorized === publicAuthorized;
    const values = { knowledgeBaseId: baseId, sourceAssetId, title, enabled, publicAuthorized, version, progress: 0, failure: null,
      indexedVersion: canKeep ? prior.indexedVersion : null, stateVersion: (prior?.stateVersion ?? 0) + 1, updatedAt: new Date(),
      indexState: enabled ? "pending" as const : "disabled" as const };
    const [row] = prior ? await tx.update(knowledgeDocuments).set(values).where(eq(knowledgeDocuments.id, prior.id)).returning()
      : await tx.insert(knowledgeDocuments).values(values).returning();
    await tx.insert(knowledgeDocumentVersions).values({ documentId: row.id, sourceAssetId, version });
    if (enabled || prior) await schedule(tx, row.id, version, enabled ? prior ? "reindex" : "index" : "remove");
    await audit(tx, actor, "knowledge_document", row.id, prior ? "revise" : "create");
    return { id: row.id, version: row.stateVersion };
  });
}

export function changeKnowledgeDocument(actor: StudioActor, id: string, version: number, action: "enable" | "disable" | "delete" | "retry") {
  return getStudioDatabase().transaction(async (tx) => {
    const row = await lockDocument(tx, id, version);
    const deleting = action === "delete" || (action === "retry" && row.indexState === "deleting");
    const enabled = action === "enable" || (action === "retry" && !deleting && row.enabled);
    if ((row.indexState === "deleting" && !deleting) || (action === "retry" && !row.failure) ||
      (action === "enable" && row.enabled) || (action === "disable" && !row.enabled)) {
      throw new AppError("KNOWLEDGE_INVALID_STATE", 409, "当前状态无法执行此操作。");
    }
    const indexState = deleting ? "deleting" : enabled ? "pending" : "disabled";
    const next = row.stateVersion + 1;
    await tx.update(knowledgeDocuments).set({ enabled, indexState, stateVersion: next, progress: 0, failure: null,
      indexedVersion: enabled ? row.indexedVersion : null, updatedAt: new Date() }).where(eq(knowledgeDocuments.id, id));
    await schedule(tx, id, row.version, enabled ? "reindex" : "remove");
    await audit(tx, actor, "knowledge_document", id, action);
    return { version: next };
  });
}

export async function listKnowledgeRevisions(id: string): Promise<KnowledgeRevision[]> {
  const versions = await getStudioDatabase().select({ version: knowledgeDocumentVersions.version, createdAt: knowledgeDocumentVersions.createdAt,
    indexedAt: knowledgeDocumentVersions.indexedAt, chunkCount: knowledgeDocumentVersions.chunkCount,
    fileName: mediaAssets.fileName, remoteDocumentId: knowledgeDocumentVersions.remoteDocumentId,
  }).from(knowledgeDocumentVersions).innerJoin(mediaAssets, eq(mediaAssets.id, knowledgeDocumentVersions.sourceAssetId))
    .where(eq(knowledgeDocumentVersions.documentId, id)).orderBy(desc(knowledgeDocumentVersions.version));
  if (!versions.length) throw missing();
  return versions.map((item) => ({ ...item, createdAt: item.createdAt.toISOString(), indexedAt: item.indexedAt?.toISOString() ?? null }));
}

export async function getKnowledgeSource(id: string, version: number) {
  const [row] = await getStudioDatabase().select({ id: mediaAssets.id }).from(knowledgeDocumentVersions)
    .innerJoin(knowledgeDocuments, eq(knowledgeDocuments.id, knowledgeDocumentVersions.documentId))
    .innerJoin(mediaAssets, eq(mediaAssets.id, knowledgeDocumentVersions.sourceAssetId))
    .where(and(eq(knowledgeDocumentVersions.documentId, id), eq(knowledgeDocumentVersions.version, version),
      isNull(knowledgeDocuments.deletedAt), eq(mediaAssets.visibility, "private"), isNull(mediaAssets.deletedAt)));
  if (!row) throw missing();
  return row.id;
}
