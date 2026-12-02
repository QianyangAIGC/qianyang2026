import "server-only";
import { and, asc, count, desc, eq, ilike, isNull, lte, or, sql } from "drizzle-orm";
import { z } from "zod";
import { getStudioDatabase, type StudioDatabase } from "@/db/studio/client";
import { auditLogs, mediaAssets, mediaDeletions, mediaUploads } from "@/db/studio/schema";
import {
  assetPartBytes, assetStartSchema, getAssetFormat, type AssetKind, type AssetMetadata,
  type AssetQuery, type AssetRow, type AssetReference, type UploadTicket,
} from "@/features/assets/contracts";
import { AppError } from "@/server/errors";
import { assetKey, createAssetStorage, type AssetStorageAdapter } from "@/server/storage/assets";
import type { StudioActor } from "@/server/studio/contracts";
import { validateStoredAsset } from "./validate";

type Tx = Parameters<Parameters<StudioDatabase["transaction"]>[0]>[0];
type Asset = typeof mediaAssets.$inferSelect;
const day = 24 * 60 * 60 * 1000;
const idSchema = z.uuid();
const noAsset = () => new AppError("ASSET_NOT_FOUND", 404, "素材不存在或无权访问。");
const assetId = (id: string) => idSchema.parse(id);
const current = (id: string) => and(eq(mediaAssets.id, assetId(id)), isNull(mediaAssets.deletedAt));

function toRow(asset: Asset): AssetRow {
  return {
    id: asset.id, name: asset.displayName ?? asset.fileName, fileName: asset.fileName,
    category: asset.category, tags: asset.tags, kind: asset.kind, mime: asset.mimeType,
    size: Number(asset.sizeBytes), createdAt: asset.createdAt.toISOString(), visibility: asset.visibility,
  };
}

const searchPattern = (value: string) => `%${value.replace(/[\\%_]/g, (c) => "\\" + c)}%`;
const ready = and(eq(mediaAssets.status, "ready"), isNull(mediaAssets.deletedAt));

export async function listAssets(query: AssetQuery) {
  const filter = and(
    ready, query.kind === "all" ? undefined : eq(mediaAssets.kind, query.kind),
    query.visibility === "all" ? undefined : eq(mediaAssets.visibility, query.visibility),
    query.category ? eq(mediaAssets.category, query.category) : undefined,
    query.tag ? sql`${mediaAssets.tags} @> ARRAY[${query.tag}]::text[]` : undefined,
    query.q ? or(ilike(mediaAssets.displayName, searchPattern(query.q)), ilike(mediaAssets.fileName, searchPattern(query.q))) : undefined,
  );
  return getStudioDatabase().transaction(async (tx) => {
    const [{ total }] = await tx.select({ total: count() }).from(mediaAssets).where(filter);
    const pageSize = 16;
    const page = Math.max(1, Math.min(query.page, Math.ceil(total / pageSize)));
    const rows = await tx.select().from(mediaAssets).where(filter).orderBy(desc(mediaAssets.createdAt), asc(mediaAssets.id))
      .limit(pageSize).offset((page - 1) * pageSize);
    return { rows: rows.map(toRow), total, page, pageSize };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}

export async function pickAssets(q: string, kind?: AssetKind | "attachment" | "hero", visibility?: "private" | "public") {
  const rows = await getStudioDatabase().select({
    id: mediaAssets.id, fileName: sql<string>`coalesce(${mediaAssets.displayName}, ${mediaAssets.fileName})`, visibility: mediaAssets.visibility,
  }).from(mediaAssets).where(and(
    ready, kind === "hero" ? or(eq(mediaAssets.kind, "image"), eq(mediaAssets.kind, "video"), eq(mediaAssets.kind, "model"))
      : kind === "attachment" ? or(eq(mediaAssets.kind, "archive"), eq(mediaAssets.kind, "document"))
      : kind ? eq(mediaAssets.kind, kind) : undefined, visibility ? eq(mediaAssets.visibility, visibility) : undefined,
    q ? or(ilike(mediaAssets.displayName, searchPattern(q)), ilike(mediaAssets.fileName, searchPattern(q))) : undefined,
  )).orderBy(desc(mediaAssets.createdAt), asc(mediaAssets.id)).limit(20);
  return rows;
}

function ticket(asset: Asset, upload: typeof mediaUploads.$inferSelect): UploadTicket {
  return { id: asset.id, partBytes: assetPartBytes, uploadedParts: Object.keys(upload.parts).map(Number), ready: asset.status === "ready" };
}

async function locateUpload(tx: Tx, id: string, actor: StudioActor) {
  const [asset] = await tx.select().from(mediaAssets).where(current(id)).for("update");
  if (!asset) throw noAsset();
  const [upload] = await tx.select().from(mediaUploads).where(and(eq(mediaUploads.assetId, id), eq(mediaUploads.actorId, actor.userId)));
  if (!upload) throw noAsset();
  if (asset.status !== "ready" && upload.expiresAt.getTime() <= Date.now()) throw new AppError("UPLOAD_EXPIRED", 409, "上传已过期，请移除此任务并重新选择文件。");
  return { asset, upload };
}

function log(tx: Tx, actor: StudioActor, action: string, id: string, changes: Record<string, unknown> = {}) {
  return tx.insert(auditLogs).values({ actorId: actor.userId, requestId: actor.requestId, action, entityType: "media_asset", entityId: id, changes });
}

export async function startUpload(input: unknown, actor: StudioActor) {
  const data = assetStartSchema.parse(input);
  const format = getAssetFormat(data.fileName);
  if (!format) throw new AppError("INVALID_FORMAT", 422, "不支持该文件类型。");
  if (data.size > format.maximum) throw new AppError("ASSET_TOO_LARGE", 413, "文件超过此格式的体积上限。");
  if (format.kind === "archive" && !data.authorizedArchive) throw new AppError("ARCHIVE_AUTHORIZATION_REQUIRED", 422, "上传前请确认你已获得工程文件授权。");
  let rollback: { store: AssetStorageAdapter; key: string; session: string } | undefined;
  try {
    return await getStudioDatabase().transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${actor.userId}), hashtext(${data.uploadToken}))`);
      const [existing] = await tx.select({ asset: mediaAssets, upload: mediaUploads }).from(mediaUploads)
        .innerJoin(mediaAssets, eq(mediaAssets.id, mediaUploads.assetId))
        .where(and(eq(mediaUploads.actorId, actor.userId), eq(mediaUploads.uploadToken, data.uploadToken)));
      if (existing) {
        if (existing.asset.fileName !== data.fileName || Number(existing.asset.sizeBytes) !== data.size ||
          (existing.asset.status !== "ready" && existing.upload.expiresAt.getTime() <= Date.now())) {
          throw new AppError("UPLOAD_CONFLICT", 409, "此上传任务已过期或文件信息已变化。");
        }
        return ticket(existing.asset, existing.upload);
      }
      const store = await createAssetStorage();
      const key = assetKey();
      const session = await store.begin(key, format.mime);
      rollback = { store, key, session };
      const [asset] = await tx.insert(mediaAssets).values({
        kind: format.kind, provider: store.provider, bucket: store.bucket, objectKey: key,
        displayName: data.fileName.slice(0, 160), fileName: data.fileName, mimeType: format.mime,
        sizeBytes: BigInt(data.size), visibility: "private", status: "pending",
      }).returning();
      const [upload] = await tx.insert(mediaUploads).values({
        actorId: actor.userId, uploadToken: data.uploadToken, assetId: asset.id,
        remoteId: session, expiresAt: new Date(Date.now() + day),
      }).returning();
      return ticket(asset, upload);
    });
  } catch (error) {
    if (rollback) {
      const pending = rollback;
      // A lost commit response must not remove a successfully indexed object.
      const found = await getStudioDatabase().select({ id: mediaAssets.id }).from(mediaAssets)
        .where(eq(mediaAssets.objectKey, pending.key)).catch(() => null);
      if (found?.length === 0) {
        await pending.store.delete(pending.key, pending.session).catch(() => {});
      }
    }
    throw error;
  }
}

export async function writePart(id: string, part: number, bytes: Buffer, actor: StudioActor) {
  return getStudioDatabase().transaction(async (tx) => {
    const { asset, upload } = await locateUpload(tx, id, actor);
    if (asset.status === "ready") return ticket(asset, upload);
    if (asset.status !== "pending") throw new AppError("UPLOAD_INVALID", 409, "此上传任务不能继续。");
    const remaining = Number(asset.sizeBytes) - (part - 1) * assetPartBytes;
    if (remaining < 1 || bytes.length !== Math.min(remaining, assetPartBytes)) throw new AppError("PART_SIZE", 422, "分片长度不正确。");
    const store = await createAssetStorage(asset);
    if (!upload.remoteId) throw new AppError("UPLOAD_INVALID", 409, "上传任务状态不完整。");
    const receipt = await store.putPart(asset.objectKey, upload.remoteId, part, bytes);
    const parts = { ...upload.parts, [String(part)]: receipt };
    await tx.update(mediaUploads).set({ parts, updatedAt: new Date() }).where(eq(mediaUploads.assetId, id));
  });
}

export async function finishUpload(id: string, actor: StudioActor) {
  const result = await getStudioDatabase().transaction(async (tx) => {
    const { asset, upload } = await locateUpload(tx, id, actor);
    if (asset.status === "ready") return toRow(asset);
    if (asset.status !== "pending") throw new AppError("UPLOAD_INVALID", 409, "请移除此任务并重新选择有效文件。");
    const size = Number(asset.sizeBytes);
    const parts = Array.from({ length: Math.ceil(size / assetPartBytes) }, (_, index) => ({
      number: index + 1, receipt: upload.parts[String(index + 1)],
    }));
    if (!upload.remoteId || parts.some((part) => !part.receipt)) throw new AppError("PARTS_MISSING", 409, "仍有分片未完成。");
    const store = await createAssetStorage(asset);
    await store.complete(asset.objectKey, upload.remoteId, parts);
    try { await validateStoredAsset(store, asset.objectKey, asset.fileName, size); }
    catch (error) {
      if (!(error instanceof AppError) || error.code !== "UNSUPPORTED_ASSET_CONTENT") throw error;
      await enqueueDelete(tx, asset, upload.remoteId);
      await log(tx, actor, "asset.reject", id);
      return null;
    }
    const [updated] = await tx.update(mediaAssets).set({ status: "ready", updatedAt: new Date() }).where(eq(mediaAssets.id, id)).returning();
    await tx.update(mediaUploads).set({ remoteId: null, updatedAt: new Date() }).where(eq(mediaUploads.assetId, id));
    await log(tx, actor, "asset.upload", id, { kind: asset.kind, size });
    return toRow(updated);
  });
  if (!result) {
    await cleanDeletion(id).catch(() => false);
    throw new AppError("ASSET_CONTENT_REJECTED", 422, "已拒绝此文件。请检查真实格式或模型外部引用后重新选择。");
  }
  return result;
}

export async function updateAsset(id: string, data: AssetMetadata, actor: StudioActor) {
  return getStudioDatabase().transaction(async (tx) => {
    const [asset] = await tx.select().from(mediaAssets).where(and(current(id), ready)).for("update");
    if (!asset) throw noAsset();
    if (data.visibility === "public" && asset.kind === "archive") {
      throw new AppError("ARCHIVE_PRIVATE_ONLY", 422, "工程附件只能在企业后台授权访问。");
    }
    if (data.visibility === "public" && asset.kind === "document") {
      const { rows } = await tx.execute(sql`
        SELECT 1 FROM studio.knowledge_document_versions WHERE source_asset_id = ${id}
        UNION ALL SELECT 1 FROM studio.knowledge_documents WHERE source_asset_id = ${id} LIMIT 1
      `);
      if (rows.length) throw new AppError("KNOWLEDGE_ASSET_PRIVATE", 409, "知识库原件和历史版本必须保持私有。");
    }
    const [updated] = await tx.update(mediaAssets).set({
      displayName: data.name, category: data.category, tags: data.tags, visibility: data.visibility, updatedAt: new Date(),
    }).where(eq(mediaAssets.id, id)).returning();
    await log(tx, actor, "asset.update", id, { visibility: data.visibility });
    return toRow(updated);
  });
}

export async function assetReferences(id: string) {
  const db = getStudioDatabase();
  const parsed = assetId(id);
  const [asset] = await db.select({ id: mediaAssets.id }).from(mediaAssets).where(current(parsed));
  if (!asset) throw noAsset();
  const { rows } = await db.execute<AssetReference>(sql`
    SELECT '作品封面' AS module, id FROM studio.projects WHERE cover_asset_id = ${parsed}
    UNION ALL SELECT '作品区块', project_id FROM studio.project_blocks WHERE media_asset_id = ${parsed}
    UNION ALL SELECT '作品图集或对比', b.project_id FROM studio.project_block_media m
      JOIN studio.project_blocks b ON b.id = m.block_id WHERE m.asset_id = ${parsed}
    UNION ALL SELECT '服务封面', id FROM studio.services WHERE cover_asset_id = ${parsed}
    UNION ALL SELECT '服务区块', service_id FROM studio.service_blocks WHERE media_asset_id = ${parsed}
    UNION ALL SELECT '服务图集或对比', b.service_id FROM studio.service_block_media m
      JOIN studio.service_blocks b ON b.id = m.block_id WHERE m.asset_id = ${parsed}
    UNION ALL SELECT '技术能力', id FROM studio.technology_modules WHERE cover_asset_id = ${parsed}
    UNION ALL SELECT '技术区块', technology_id FROM studio.technology_blocks WHERE media_asset_id = ${parsed}
    UNION ALL SELECT '技术图集或对比', b.technology_id FROM studio.technology_block_media m
      JOIN studio.technology_blocks b ON b.id = m.block_id WHERE m.asset_id = ${parsed}
    UNION ALL SELECT '技术演示', id FROM studio.interactive_demos WHERE cover_asset_id = ${parsed}
    UNION ALL SELECT '体验素材', id FROM studio.interactive_demos WHERE primary_asset_id = ${parsed} OR secondary_asset_id = ${parsed}
    UNION ALL SELECT '3D 资产', id FROM studio.model_assets WHERE media_asset_id = ${parsed} OR poster_asset_id = ${parsed}
    UNION ALL SELECT '3D 预览视频', id FROM studio.model_assets WHERE preview_video_id = ${parsed}
    UNION ALL SELECT '3D 原始工程', id FROM studio.model_assets WHERE engineering_asset_id = ${parsed}
    UNION ALL SELECT '企业资料', id FROM studio.company_profiles WHERE logo_asset_id = ${parsed}
    UNION ALL SELECT '企业图片', id FROM studio.company_profiles WHERE feature_asset_id = ${parsed}
    UNION ALL SELECT '团队成员', id FROM studio.team_members WHERE portrait_asset_id = ${parsed}
    UNION ALL SELECT '企业荣誉', id FROM studio.company_honors WHERE certificate_asset_id = ${parsed}
    UNION ALL SELECT '知识文档', id FROM studio.knowledge_documents WHERE source_asset_id = ${parsed}
    UNION ALL SELECT '知识文档历史版本', document_id FROM studio.knowledge_document_versions WHERE source_asset_id = ${parsed}
    UNION ALL SELECT '网站设置', id FROM studio.site_settings WHERE og_asset_id = ${parsed}
    UNION ALL SELECT '首页主视觉', id FROM studio.site_settings WHERE hero_asset_id = ${parsed}
    UNION ALL SELECT '企业宣传片', id FROM studio.site_settings WHERE showreel_asset_id = ${parsed}
    UNION ALL SELECT '网站品牌素材', id FROM studio.site_settings WHERE logo_asset_id = ${parsed} OR favicon_asset_id = ${parsed}
      OR presentation->'heroSlides' ? ${parsed}::text
    UNION ALL SELECT '可恢复的网站配置', id FROM studio.site_setting_revisions WHERE published AND
      (snapshot->>'logoAssetId' = ${parsed}::text OR snapshot->>'faviconAssetId' = ${parsed}::text OR snapshot->>'ogAssetId' = ${parsed}::text
        OR snapshot->>'heroAssetId' = ${parsed}::text OR snapshot->>'showreelAssetId' = ${parsed}::text
        OR snapshot->'presentation'->'heroSlides' ? ${parsed}::text)
    LIMIT 200
  `);
  return rows;
}

async function enqueueDelete(tx: Tx, asset: Asset, remoteId?: string | null) {
  await tx.insert(mediaDeletions).values({
    assetId: asset.id, provider: asset.provider, bucket: asset.bucket, objectKey: asset.objectKey, remoteId,
  });
  await tx.delete(mediaAssets).where(eq(mediaAssets.id, asset.id));
}

async function cleanDeletion(id: string) {
  const db = getStudioDatabase();
  const [job] = await db.select().from(mediaDeletions).where(eq(mediaDeletions.assetId, id));
  if (!job) return true;
  const store = await createAssetStorage(job);
  await store.delete(job.objectKey, job.remoteId);
  await db.delete(mediaDeletions).where(eq(mediaDeletions.assetId, id));
  return true;
}

export async function deleteAsset(id: string, actor: StudioActor) {
  try {
    await getStudioDatabase().transaction(async (tx) => {
      const [asset] = await tx.select().from(mediaAssets).where(current(id)).for("update");
      if (!asset) {
        const [job] = await tx.select({ id: mediaDeletions.assetId }).from(mediaDeletions).where(eq(mediaDeletions.assetId, id));
        if (job) return;
        throw noAsset();
      }
      const [upload] = await tx.select().from(mediaUploads).where(eq(mediaUploads.assetId, id));
      // The physical FK validates every reference, including new relationships created concurrently.
      await enqueueDelete(tx, asset, upload?.remoteId);
      await log(tx, actor, "asset.delete", id);
    });
  } catch (error) {
    if (error instanceof Error && error.cause instanceof Error && "code" in error.cause && error.cause.code === "23503") {
      throw new AppError("ASSET_IN_USE", 409, "素材仍被引用，请解除关联后再删除。");
    }
    throw error;
  }
  return { cleaned: await cleanDeletion(id).catch(() => false) };
}

export async function maintainAssetStorage() {
  const db = getStudioDatabase();
  const now = new Date();
  await db.transaction(async (tx) => {
    const stale = await tx.select({ asset: mediaAssets, upload: mediaUploads }).from(mediaAssets)
      .innerJoin(mediaUploads, eq(mediaUploads.assetId, mediaAssets.id))
      .where(and(eq(mediaAssets.status, "pending"), lte(mediaUploads.expiresAt, now)))
      .limit(40).for("update", { of: mediaAssets, skipLocked: true });
    for (const { asset, upload } of stale) await enqueueDelete(tx, asset, upload.remoteId);
    await tx.delete(mediaUploads).where(and(lte(mediaUploads.expiresAt, now), isNull(mediaUploads.remoteId)));
  });
  const jobs = await db.select({ id: mediaDeletions.assetId }).from(mediaDeletions).orderBy(asc(mediaDeletions.createdAt)).limit(100);
  let failed = 0;
  for (const job of jobs) if (!await cleanDeletion(job.id).catch(() => false)) failed++;
  return { attempted: jobs.length, failed };
}

export async function getDownloadable(id: string, publicOnly: boolean) {
  const [asset] = await getStudioDatabase().select().from(mediaAssets).where(and(
    current(id), ready, publicOnly ? eq(mediaAssets.visibility, "public") : undefined,
    publicOnly ? sql`${mediaAssets.kind} <> 'archive'` : undefined,
    publicOnly ? sql`NOT EXISTS (SELECT 1 FROM studio.knowledge_document_versions AS kv
      WHERE kv.source_asset_id = ${mediaAssets.id})` : undefined,
  ));
  if (!asset) throw noAsset();
  const format = getAssetFormat(asset.fileName);
  // Fail closed for older rows whose untrusted metadata has no supported format.
  if (!format || format.mime !== asset.mimeType || format.kind !== asset.kind || Number(asset.sizeBytes) > format.maximum) throw noAsset();
  return asset;
}
