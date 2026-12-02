import "server-only";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import { getStudioDatabase, type StudioDatabase } from "@/db/studio/client";
import { auditLogs, mediaAssets, modelAssets, modelProjects, projects } from "@/db/studio/schema";
import { expectedVersion } from "@/features/admin/contracts";
import { modelCategory, modelInput, modelSlug, viewerSettings, type ModelCategory, type ModelEditorRecord, type ModelRow } from "@/features/showroom/contracts";
import { AppError } from "@/server/errors";
import { ContentError } from "./project-content";
import type { StudioActor } from "./contracts";

type Tx = Parameters<Parameters<StudioDatabase["transaction"]>[0]>[0];
type Model = typeof modelAssets.$inferSelect;
type ModelAsset = typeof mediaAssets.$inferSelect;
const repeatable = { isolationLevel: "repeatable read", accessMode: "read only" } as const;
const modelNotFound = () => new AppError("MODEL_NOT_FOUND", 404, "展品当前不可访问。");
const availableModel = and(eq(modelAssets.status, "published"), eq(modelAssets.publicAuthorized, true), isNull(modelAssets.deletedAt));

export async function listAdminModels(): Promise<ModelRow[]> {
  const records = await getStudioDatabase().select({
    id: modelAssets.id, slug: modelAssets.slug, title: modelAssets.title, position: modelAssets.position, version: modelAssets.version,
    publicAuthorized: modelAssets.publicAuthorized, status: modelAssets.status, category: modelAssets.category,
  }).from(modelAssets).where(isNull(modelAssets.deletedAt)).orderBy(asc(modelAssets.position), asc(modelAssets.id));
  return records.map((row) => ({ ...row, category: modelCategory.catch("prop").parse(row.category) }));
}

export async function showroomProjectOptions() {
  return getStudioDatabase().select({ id: projects.id, title: projects.title }).from(projects)
    .where(isNull(projects.deletedAt)).orderBy(asc(projects.title));
}

export function getAdminModel(id: string): Promise<ModelEditorRecord> {
  return getStudioDatabase().transaction(async (tx) => {
    const [row] = await tx.select().from(modelAssets).where(and(eq(modelAssets.id, id), isNull(modelAssets.deletedAt)));
    if (!row) throw modelNotFound();
    const links = await tx.select({ id: modelProjects.projectId }).from(modelProjects).where(eq(modelProjects.modelId, id));
    return { ...row, category: modelCategory.catch("prop").parse(row.category),
      viewer: viewerSettings.parse(row.viewerSettings), projectIds: links.map((link) => link.id) };
  }, repeatable);
}

function cleanByType(asset: ModelAsset | undefined, kind: ModelAsset["kind"], visibility?: ModelAsset["visibility"]): asset is ModelAsset {
  return !!asset && asset.kind === kind && asset.status === "ready" && !asset.deletedAt && (!visibility || asset.visibility === visibility);
}

async function getMaterials(tx: Tx, ids: (string | null)[], locked = false) {
  const values = ids.filter((id): id is string => !!id);
  if (!values.length) return new Map<string, ModelAsset>();
  const query = tx.select().from(mediaAssets).where(inArray(mediaAssets.id, values)).orderBy(asc(mediaAssets.id));
  const items = await (locked ? query.for("share") : query);
  return new Map(items.map((item) => [item.id, item]));
}

async function validateMaterials(tx: Tx, input: Pick<Model, "mediaAssetId" | "posterAssetId" | "previewVideoId" | "engineeringAssetId">, publishing: boolean) {
  const { mediaAssetId, posterAssetId, previewVideoId, engineeringAssetId } = input;
  const assets = await getMaterials(tx, [mediaAssetId, posterAssetId, previewVideoId, engineeringAssetId], true);
  const source = assets.get(mediaAssetId);
  const visibility = publishing ? "public" : undefined;
  if (!cleanByType(source, "model", visibility) || !["model/gltf-binary", "model/gltf+json"].includes(source.mimeType)) {
    throw new AppError("INVALID_SHOWROOM_MODEL", 422, "请选择已入库的 GLB 或自包含 glTF。发布时模型必须公开。");
  }
  if ((publishing || posterAssetId) && !cleanByType(assets.get(posterAssetId ?? ""), "image", visibility)) {
    throw new AppError("INVALID_SHOWROOM_POSTER", 422, "发布展品需要一张已授权公开的静态封面。");
  }
  if (previewVideoId && !cleanByType(assets.get(previewVideoId), "video", visibility)) throw new ContentError("INVALID_ASSET");
  if (engineeringAssetId && !cleanByType(assets.get(engineeringAssetId), "archive", "private")) {
    throw new AppError("INVALID_ENGINEERING_FILE", 422, "请选择素材库中的私有工程附件。");
  }
  return source.mimeType === "model/gltf-binary" ? "glb" as const : "gltf" as const;
}

async function lockModel(tx: Tx, id: string, version: number) {
  const [row] = await tx.select().from(modelAssets).where(and(eq(modelAssets.id, id), isNull(modelAssets.deletedAt))).for("update");
  if (!row) throw modelNotFound();
  if (row.version !== expectedVersion.parse(version)) throw new ContentError("VERSION_CONFLICT");
  return row;
}

function audit(tx: Tx, actor: StudioActor, action: string, id: string, version: number) {
  return tx.insert(auditLogs).values({ actorId: actor.userId, requestId: actor.requestId, entityType: "showroom_model",
    entityId: id, action: `showroom_model.${action}`, changes: { version } });
}

export async function writeModel(actor: StudioActor, raw: unknown, id?: string, version?: number) {
  const { viewer, projectIds, ...input } = modelInput.parse(raw);
  try {
    return await getStudioDatabase().transaction(async (tx) => {
      const prior = id ? await lockModel(tx, id, expectedVersion.parse(version)) : null;
      if (prior?.status === "published") throw new ContentError("INVALID_STATE");
      const format = await validateMaterials(tx, input, false);
      if (projectIds.length) {
        const links = await tx.select({ id: projects.id }).from(projects)
          .where(and(inArray(projects.id, projectIds), isNull(projects.deletedAt))).for("key share");
        if (links.length !== projectIds.length) throw new AppError("INVALID_RELATED_PROJECT", 422, "关联作品不存在或已移除。");
      }
      const fields = { ...input, format, viewerSettings: viewer, version: (prior?.version ?? 0) + 1, updatedAt: new Date() };
      const [row] = prior ? await tx.update(modelAssets).set(fields).where(eq(modelAssets.id, prior.id)).returning()
        : await tx.insert(modelAssets).values(fields).returning();
      await tx.delete(modelProjects).where(eq(modelProjects.modelId, row.id));
      if (projectIds.length) await tx.insert(modelProjects).values(projectIds.map((projectId) => ({ modelId: row.id, projectId })));
      await audit(tx, actor, id ? "update" : "create", row.id, row.version);
      return { id: row.id, version: row.version };
    });
  } catch (error) {
    if (error instanceof Error && error.cause instanceof Error && "code" in error.cause && error.cause.code === "23505") {
      throw new AppError("MODEL_DUPLICATE", 409, "此链接标识或模型文件已被另一个展品使用。");
    }
    throw error;
  }
}

export function transitionModel(actor: StudioActor, id: string, version: number, action: "publish" | "hide") {
  return getStudioDatabase().transaction(async (tx) => {
    const row = await lockModel(tx, id, version);
    const publishing = action === "publish";
    if (publishing ? row.status === "published" : row.status !== "published") throw new ContentError("INVALID_STATE");
    if (publishing) {
      if (!row.publicAuthorized) throw new ContentError("PUBLIC_AUTHORIZATION_REQUIRED");
      viewerSettings.parse(row.viewerSettings);
      await validateMaterials(tx, row, true);
    }
    const updatedAt = new Date();
    const next = row.version + 1;
    await tx.update(modelAssets).set({ status: publishing ? "published" : "hidden",
      updatedAt, version: next, ...(publishing ? { publishedAt: updatedAt } : {}) }).where(eq(modelAssets.id, id));
    await audit(tx, actor, action, id, next);
    return { version: next };
  });
}

export async function listShowroom(category?: ModelCategory) {
  const poster = alias(mediaAssets, "showroom_posters");
  const rows = await getStudioDatabase().select({
    slug: modelAssets.slug, title: modelAssets.title, summary: modelAssets.summary, category: modelAssets.category, posterId: poster.id,
  }).from(modelAssets).leftJoin(poster, and(eq(poster.id, modelAssets.posterAssetId),
    eq(poster.kind, "image"), eq(poster.visibility, "public"), eq(poster.status, "ready"), isNull(poster.deletedAt)))
    .where(and(availableModel, category ? eq(modelAssets.category, category) : undefined))
    .orderBy(asc(modelAssets.position), asc(modelAssets.id));
  return rows.map((row) => ({ ...row, category: modelCategory.catch("prop").parse(row.category) }));
}

export async function readShowroom(slug: string) {
  if (!modelSlug.safeParse(slug).success) return null;
  return getStudioDatabase().transaction(async (tx) => {
    const [row] = await tx.select().from(modelAssets).where(and(availableModel, eq(modelAssets.slug, slug)));
    if (!row) return null;
    const assets = await getMaterials(tx, [row.mediaAssetId, row.posterAssetId, row.previewVideoId]);
    const model = assets.get(row.mediaAssetId);
    const poster = assets.get(row.posterAssetId ?? "");
    const video = assets.get(row.previewVideoId ?? "");
    const links = await tx.select({ slug: projects.slug, title: projects.title }).from(modelProjects)
      .innerJoin(projects, eq(projects.id, modelProjects.projectId))
      .where(and(eq(modelProjects.modelId, row.id), eq(projects.publicAuthorized, true), eq(projects.status, "published"), isNull(projects.deletedAt)))
      .orderBy(asc(projects.position), asc(projects.id));
    return {
      title: row.title, slug: row.slug, summary: row.summary, category: modelCategory.catch("prop").parse(row.category),
      faceCount: row.faceCount, software: row.software, materialNotes: row.materialNotes, parameters: row.parameters,
      viewer: viewerSettings.parse(row.viewerSettings), projects: links,
      source: cleanByType(model, "model", "public") ? { id: model.id, bytes: Number(model.sizeBytes) } : null,
      posterId: cleanByType(poster, "image", "public") ? poster.id : null,
      videoId: cleanByType(video, "video", "public") ? video.id : null,
      engineeringDownload: row.engineeringDownload && !!row.engineeringAssetId,
    };
  }, repeatable);
}

export function authorizeEngineeringDownload(actor: StudioActor, slug: string) {
  return getStudioDatabase().transaction(async (tx) => {
    const [row] = await tx.select().from(modelAssets)
      .where(and(availableModel, eq(modelAssets.slug, modelSlug.parse(slug)), eq(modelAssets.engineeringDownload, true))).for("share");
    if (!row?.engineeringAssetId) throw modelNotFound();
    const [file] = await tx.select().from(mediaAssets).where(eq(mediaAssets.id, z.uuid().parse(row.engineeringAssetId)));
    if (!cleanByType(file, "archive", "private")) throw modelNotFound();
    await audit(tx, actor, "engineering_download", row.id, row.version);
    return file.id;
  });
}
