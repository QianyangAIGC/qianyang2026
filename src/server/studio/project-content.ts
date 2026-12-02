import "server-only";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import type { StudioDatabase } from "@/db/studio/client";
import { auditLogs, mediaAssets, projectBlockMedia, projectBlocks, projectCategories, projectCategoryLinks, projects } from "@/db/studio/schema";
import { expectedVersion as versionSchema, projectEditorInput, projectFields, type ProjectEditorData } from "@/features/admin/contracts";
import { blockAssets, contentBlockSchema, type ContentBlock } from "@/features/studio-content/blocks";
import { parseStudioEmbed } from "./assets/embed";
import type { AuthService, ContentService, StudioActor } from "./contracts";

const slugSchema = projectFields.shape.slug;
const updateSchema = projectEditorInput.extend({ expectedVersion: versionSchema });
type Transaction = Parameters<Parameters<StudioDatabase["transaction"]>[0]>[0];
type Project = typeof projects.$inferSelect;
type Media = Pick<typeof mediaAssets.$inferSelect, "kind" | "status" | "visibility" | "deletedAt">;

export class ContentError extends Error {
  constructor(public readonly code: "NOT_FOUND" | "VERSION_CONFLICT" | "INVALID_STATE" | "INVALID_ASSET" | "INVALID_CATEGORY" | "PUBLIC_AUTHORIZATION_REQUIRED") {
    super(code);
  }
}

export function mediaMatches(block: ContentBlock, asset: Media) {
  if (block.kind === "download") return asset.kind === "archive" || asset.kind === "document";
  if (block.kind === "model_3d") return asset.kind === "model";
  if (block.kind === "gallery" || block.kind === "comparison") return asset.kind === "image";
  return asset.kind === block.kind;
}

export function parseStoredBlock(block: Pick<typeof projectBlocks.$inferSelect, "kind" | "schemaVersion" | "mediaAssetId" | "config" | "position">, assetIds: string[]) {
  const { kind, schemaVersion, mediaAssetId, config, position } = block;
  return contentBlockSchema.parse({
    kind, schemaVersion, position, config,
    ...(mediaAssetId ? { mediaAssetId } : {}),
    ...(kind === "gallery" || kind === "comparison" ? { assetIds } : {}),
  });
}

async function readProjectBlocks(db: Transaction, id: string) {
  const rows = await db.select().from(projectBlocks).where(eq(projectBlocks.projectId, id))
    .orderBy(asc(projectBlocks.position), asc(projectBlocks.id));
  if (!rows.length) return [];
  const assets = await db.select().from(projectBlockMedia).where(inArray(projectBlockMedia.blockId, rows.map((row) => row.id)))
    .orderBy(asc(projectBlockMedia.position));
  const byBlock = Map.groupBy(assets, (entry) => entry.blockId);
  return rows.map((row) => parseStoredBlock(row, (byBlock.get(row.id) ?? []).map((entry) => entry.assetId)));
}

export async function readAdminProject(db: StudioDatabase, id: string): Promise<ProjectEditorData> {
  return db.transaction(async (tx) => {
    const [project] = await tx.select().from(projects).where(and(eq(projects.id, z.uuid().parse(id)), isNull(projects.deletedAt)));
    if (!project) throw new ContentError("NOT_FOUND");
    const categories = await tx.select({ id: projectCategoryLinks.categoryId }).from(projectCategoryLinks)
      .where(eq(projectCategoryLinks.projectId, id));
    return { ...project, categoryIds: categories.map((entry) => entry.id), blocks: await readProjectBlocks(tx, id) };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}

export async function readMedia(db: Transaction, coverId: string | null, blocks: ContentBlock[]) {
  const ids = new Set(blocks.flatMap(blockAssets));
  if (coverId) ids.add(coverId);
  if (!ids.size) return new Map<string, Media>();
  const items = await db.select({
    id: mediaAssets.id, kind: mediaAssets.kind, status: mediaAssets.status,
    visibility: mediaAssets.visibility, deletedAt: mediaAssets.deletedAt,
  }).from(mediaAssets).where(inArray(mediaAssets.id, [...ids]));
  return new Map(items.map((item) => [item.id, item]));
}

export function publiclyAvailable(asset: Media | undefined): asset is Media {
  return !!asset && asset.status === "ready" && asset.visibility === "public" && !asset.deletedAt;
}

export async function validateMedia(tx: Transaction, coverId: string | null, blocks: ContentBlock[], publishing: boolean) {
  const items = await readMedia(tx, coverId, blocks);
  function valid(asset: Media | undefined): asset is Media {
    return !!asset && asset.status === "ready" && !asset.deletedAt;
  }
  if (coverId) {
    const cover = items.get(coverId);
    if (!valid(cover) || cover.kind !== "image" || (publishing && !publiclyAvailable(cover))) throw new ContentError("INVALID_ASSET");
  }
  for (const block of blocks) {
    for (const id of blockAssets(block)) {
      const asset = items.get(id);
      if (!valid(asset) || !mediaMatches(block, asset) ||
          (publishing && block.kind !== "download" && !publiclyAvailable(asset))) throw new ContentError("INVALID_ASSET");
    }
  }
}

async function replaceBlocks(tx: Transaction, projectId: string, blocks: ContentBlock[]) {
  await tx.delete(projectBlocks).where(eq(projectBlocks.projectId, projectId));
  if (!blocks.length) return;
  const rows = await tx.insert(projectBlocks).values(blocks.map((block) => ({
    projectId, kind: block.kind, config: block.config, position: block.position, schemaVersion: block.schemaVersion,
    mediaAssetId: "mediaAssetId" in block ? block.mediaAssetId : null,
  }))).returning({ id: projectBlocks.id, position: projectBlocks.position });
  const blockIds = new Map(rows.map((row) => [row.position, row.id]));
  const media = blocks.flatMap((block) => "assetIds" in block ? block.assetIds.map((assetId, position) => ({
    assetId, position, blockId: blockIds.get(block.position)!,
  })) : []);
  if (media.length) await tx.insert(projectBlockMedia).values(media);
}

export function prepareBlocks(blocks: ContentBlock[]) {
  return blocks.map((block, position) => block.kind === "video_embed" ? {
    ...block, position, config: {
      title: block.config.title, source: parseStudioEmbed({ mode: "iframe", input: block.config.source }).sourceUrl,
    },
  } : { ...block, position });
}

async function replaceCategories(tx: Transaction, projectId: string, ids: string[]) {
  if (ids.length) {
    const found = await tx.select({ id: projectCategories.id }).from(projectCategories).where(inArray(projectCategories.id, ids)).for("key share");
    if (found.length !== ids.length) throw new ContentError("INVALID_CATEGORY");
  }
  await tx.delete(projectCategoryLinks).where(eq(projectCategoryLinks.projectId, projectId));
  if (ids.length) await tx.insert(projectCategoryLinks).values(ids.map((categoryId) => ({ categoryId, projectId })));
}

async function lockProject(tx: Transaction, id: string, version: number) {
  const [project] = await tx.select().from(projects)
    .where(and(eq(projects.id, z.uuid().parse(id)), isNull(projects.deletedAt))).for("update");
  if (!project) throw new ContentError("NOT_FOUND");
  if (project.version !== versionSchema.parse(version)) throw new ContentError("VERSION_CONFLICT");
  return project;
}

function record(tx: Transaction, actor: StudioActor, action: string, id: string, version: number) {
  return tx.insert(auditLogs).values({
    actorId: actor.userId, requestId: actor.requestId, action,
    entityType: "project", entityId: id, changes: { version },
  });
}

export async function readPublishedProject(db: StudioDatabase, input: string) {
  const slug = slugSchema.safeParse(input);
  if (!slug.success) return null;
  return db.transaction(async (tx) => {
    const [project] = await tx.select().from(projects).where(and(
      eq(projects.slug, slug.data), eq(projects.status, "published"), eq(projects.publicAuthorized, true), isNull(projects.deletedAt),
    ));
    if (!project) return null;
    const blocks = await readProjectBlocks(tx, project.id);
    const assets = await readMedia(tx, project.coverAssetId, blocks);
    const categories = await tx.select({ slug: projectCategories.slug, name: projectCategories.name })
      .from(projectCategoryLinks).innerJoin(projectCategories, eq(projectCategoryLinks.categoryId, projectCategories.id))
      .where(and(eq(projectCategoryLinks.projectId, project.id), eq(projectCategories.enabled, true)))
      .orderBy(asc(projectCategories.position), asc(projectCategories.id));
    return {
      id: project.id, slug: project.slug, title: project.title, summary: project.summary,
      englishTitle: project.englishTitle, customerName: project.customerPublic ? project.customerName || null : null,
      productionDate: project.productionDate, tools: project.tools, projectRole: project.projectRole,
      tags: project.tags, featured: project.featured, categories,
      coverAssetId: project.coverAssetId && publiclyAvailable(assets.get(project.coverAssetId)) ? project.coverAssetId : null,
      blocks: blocks.filter((block) => blockAssets(block).every((id) => {
        const asset = assets.get(id);
        return publiclyAvailable(asset) && asset.kind !== "archive" && mediaMatches(block, asset);
      })),
    };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}

export function createProjectContentService(db: StudioDatabase, auth: AuthService): ContentService {
  async function transition(
    request: Request,
    id: string,
    expectedVersion: number,
    action: "publish" | "hide" | "withdraw" | "delete",
    next: (project: Project, now: Date) => Partial<typeof projects.$inferInsert>,
  ) {
    const actor = await auth.requireCapability(request, action === "delete" ? "content:delete" : "content:publish");
    return db.transaction(async (tx) => {
      const project = await lockProject(tx, id, expectedVersion);
      const mayTransition = action === "withdraw" ? project.status !== "draft"
        : action === "hide" ? project.status === "published" : project.status !== "published";
      if (!mayTransition) throw new ContentError("INVALID_STATE");
      if (action === "publish") {
        if (!project.publicAuthorized) throw new ContentError("PUBLIC_AUTHORIZATION_REQUIRED");
        await validateMedia(tx, project.coverAssetId, await readProjectBlocks(tx, id), true);
      }
      const now = new Date();
      const version = project.version + 1;
      await tx.update(projects).set({ ...next(project, now), updatedAt: now, version }).where(eq(projects.id, id));
      await record(tx, actor, `project.${action}`, id, version);
      return { version };
    });
  }

  return {
    getPublishedProject: (input) => readPublishedProject(db, input),
    async createProject(request, input) {
      const actor = await auth.requireCapability(request, "content:write");
      const { blocks: inputs = [], categoryIds = [], ...draft } = projectEditorInput.parse(input);
      const blocks = prepareBlocks(inputs);
      return db.transaction(async (tx) => {
        await validateMedia(tx, draft.coverAssetId, blocks, false);
        const [project] = await tx.insert(projects).values(draft).returning({ id: projects.id, version: projects.version });
        await replaceBlocks(tx, project.id, blocks);
        await replaceCategories(tx, project.id, categoryIds);
        await record(tx, actor, "project.create", project.id, project.version);
        return project;
      });
    },
    async updateProject(request, id, input) {
      const actor = await auth.requireCapability(request, "content:write");
      const { expectedVersion, blocks: inputs, categoryIds, ...draft } = updateSchema.parse(input);
      const blocks = inputs && prepareBlocks(inputs);
      return db.transaction(async (tx) => {
        const project = await lockProject(tx, id, expectedVersion);
        if (project.status === "published") throw new ContentError("INVALID_STATE");
        await validateMedia(tx, draft.coverAssetId, blocks ?? await readProjectBlocks(tx, id), false);
        const version = project.version + 1;
        await tx.update(projects).set({ ...draft, version, updatedAt: new Date() }).where(eq(projects.id, id));
        if (blocks) await replaceBlocks(tx, id, blocks);
        if (categoryIds) await replaceCategories(tx, id, categoryIds);
        await record(tx, actor, "project.update", id, version);
        return { version };
      });
    },
    publishProject: (request, id, version) => transition(request, id, version, "publish", (_project, now) => ({
      status: "published", publishedAt: now,
    })),
    hideProject: (request, id, version) => transition(request, id, version, "hide", () => ({ status: "hidden" })),
    withdrawProject: (request, id, version) => transition(request, id, version, "withdraw", () => ({ status: "draft", publishedAt: null })),
    async deleteProject(request, id, version) {
      await transition(request, id, version, "delete", (_project, now) => ({ status: "hidden", deletedAt: now }));
    },
  };
}
