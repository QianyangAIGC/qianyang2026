import "server-only";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { getStudioDatabase, type StudioDatabase } from "@/db/studio/client";
import {
  auditLogs, interactiveDemos, mediaAssets, projectServiceLinks, projects, serviceBlockMedia, serviceBlocks, services,
  technologyBlockMedia, technologyBlocks, technologyModules,
} from "@/db/studio/schema";
import {
  capabilitySlug, capabilityVersion, demoConfiguration, demoInput, serviceInput, serviceOutline, technologyInput,
  type CapabilityKind, type CapabilityRecord, type CapabilityRow, type DemoConfiguration,
} from "@/features/capabilities/contracts";
import { blockAssets, type ContentBlock } from "@/features/studio-content/blocks";
import { AppError } from "@/server/errors";
import { parseStudioEmbed } from "./assets/embed";
import { ContentError, mediaMatches, parseStoredBlock, prepareBlocks, publiclyAvailable, readMedia, validateMedia } from "./project-content";
import type { StudioActor } from "./contracts";

type Tx = Parameters<Parameters<StudioDatabase["transaction"]>[0]>[0];
type Editorial = "services" | "technology";
const tables = { services, technology: technologyModules, lab: interactiveDemos } as const;
const notFound = () => new AppError("CAPABILITY_NOT_FOUND", 404, "内容不存在或已移除。");
const publicFilter = (table: (typeof tables)[CapabilityKind]) =>
  and(eq(table.status, "published"), eq(table.publicAuthorized, true), isNull(table.deletedAt));
const order = { isolationLevel: "repeatable read", accessMode: "read only" } as const;

export async function listAdminCapabilities(kind: CapabilityKind): Promise<CapabilityRow[]> {
  const table = tables[kind];
  return getStudioDatabase().select({
    id: table.id, title: table.title, slug: table.slug, position: table.position, status: table.status,
    version: table.version, publicAuthorized: table.publicAuthorized,
  }).from(table).where(isNull(table.deletedAt)).orderBy(asc(table.position), asc(table.id));
}

export async function capabilityOptions() {
  const db = getStudioDatabase();
  const [projectOptions, technologyOptions] = await Promise.all([
    db.select({ id: projects.id, title: projects.title }).from(projects).where(isNull(projects.deletedAt)).orderBy(asc(projects.title)),
    db.select({ id: technologyModules.id, title: technologyModules.title }).from(technologyModules)
      .where(isNull(technologyModules.deletedAt)).orderBy(asc(technologyModules.title)),
  ]);
  return { projectOptions, technologyOptions };
}

async function readBlocks(tx: Tx, kind: Editorial, id: string) {
  const rows = kind === "services"
    ? await tx.select().from(serviceBlocks).where(eq(serviceBlocks.serviceId, id)).orderBy(asc(serviceBlocks.position), asc(serviceBlocks.id))
    : await tx.select().from(technologyBlocks).where(eq(technologyBlocks.technologyId, id)).orderBy(asc(technologyBlocks.position), asc(technologyBlocks.id));
  if (!rows.length) return [];
  const link = kind === "services" ? serviceBlockMedia : technologyBlockMedia;
  const items = await tx.select().from(link).where(inArray(link.blockId, rows.map((row) => row.id))).orderBy(asc(link.position));
  const byBlock = Map.groupBy(items, (item) => item.blockId);
  return rows.map((row) => parseStoredBlock(row, (byBlock.get(row.id) ?? []).map((item) => item.assetId)));
}

async function replaceBlocks(tx: Tx, kind: Editorial, id: string, blocks: ContentBlock[]) {
  if (kind === "services") await tx.delete(serviceBlocks).where(eq(serviceBlocks.serviceId, id));
  else await tx.delete(technologyBlocks).where(eq(technologyBlocks.technologyId, id));
  if (!blocks.length) return;
  const values = blocks.map((block) => ({
    kind: block.kind, config: block.config, position: block.position, schemaVersion: block.schemaVersion,
    mediaAssetId: "mediaAssetId" in block ? block.mediaAssetId : null,
  }));
  const created = kind === "services"
    ? await tx.insert(serviceBlocks).values(values.map((row) => ({ ...row, serviceId: id })))
      .returning({ id: serviceBlocks.id, position: serviceBlocks.position })
    : await tx.insert(technologyBlocks).values(values.map((row) => ({ ...row, technologyId: id })))
      .returning({ id: technologyBlocks.id, position: technologyBlocks.position });
  const byPosition = new Map(created.map((row) => [row.position, row.id]));
  const links = blocks.flatMap((block) => "assetIds" in block ? block.assetIds.map((assetId, position) => ({
    blockId: byPosition.get(block.position)!, position, assetId,
  })) : []);
  if (!links.length) return;
  if (kind === "services") await tx.insert(serviceBlockMedia).values(links);
  else await tx.insert(technologyBlockMedia).values(links);
}

async function editorRecord(tx: Tx, kind: CapabilityKind, id: string): Promise<CapabilityRecord> {
  if (kind === "services") {
    const [row] = await tx.select().from(services).where(and(eq(services.id, id), isNull(services.deletedAt)));
    if (!row) throw notFound();
    const links = await tx.select({ id: projectServiceLinks.projectId }).from(projectServiceLinks).where(eq(projectServiceLinks.serviceId, id));
    return { ...row, details: serviceOutline.parse(row.details), projectIds: links.map((link) => link.id), blocks: await readBlocks(tx, kind, id) };
  }
  if (kind === "technology") {
    const [row] = await tx.select().from(technologyModules).where(and(eq(technologyModules.id, id), isNull(technologyModules.deletedAt)));
    if (!row) throw notFound();
    return { ...row, blocks: await readBlocks(tx, kind, id) };
  }
  const [row] = await tx.select().from(interactiveDemos).where(and(eq(interactiveDemos.id, id), isNull(interactiveDemos.deletedAt)));
  if (!row) throw notFound();
  const config = demoConfiguration.safeParse({ ...row.settings, kind: row.demoKey });
  return { ...row, config: config.data };
}

export function getAdminCapability(kind: CapabilityKind, id: string) {
  return getStudioDatabase().transaction((tx) => editorRecord(tx, kind, id), order);
}

async function lockCapability(tx: Tx, kind: CapabilityKind, id: string, expectedVersion: number) {
  const table = tables[kind];
  const [row] = await tx.select({ version: table.version, status: table.status }).from(table)
    .where(and(eq(table.id, id), isNull(table.deletedAt))).for("update");
  if (!row) throw notFound();
  if (row.version !== capabilityVersion.parse(expectedVersion)) throw new ContentError("VERSION_CONFLICT");
  return row;
}

async function validateDemoAssets(tx: Tx, config: DemoConfiguration, primary: string | null, secondary: string | null, publishing: boolean) {
  const slots = config.kind === "comparison" ? [{ id: primary, kind: "image" }, { id: secondary, kind: "image" }]
    : config.kind === "model" ? [{ id: primary, kind: "model" }]
      : config.kind === "parameters" ? [{ id: primary, kind: "image" }] : [];
  if (slots.length && (slots.some((slot) => !slot.id) || (config.kind === "comparison" && primary === secondary))) {
    throw new AppError("DEMO_ASSETS_REQUIRED", 422, "请选择所需素材。前后对比需要两张不同的图片。");
  }
  if (!slots.length) return;
  const rows = await tx.select().from(mediaAssets).where(inArray(mediaAssets.id, slots.map((slot) => slot.id!)));
  if (!slots.every(({ id, kind }) => rows.some((row) => row.id === id && row.kind === kind && row.status === "ready" &&
    !row.deletedAt && (!publishing || row.visibility === "public")))) throw new ContentError("INVALID_ASSET");
}

async function audit(tx: Tx, actor: StudioActor, kind: CapabilityKind, id: string, action: string, version: number) {
  const entity = { services: "service", technology: "technology_module", lab: "interactive_demo" }[kind];
  await tx.insert(auditLogs).values({ actorId: actor.userId, requestId: actor.requestId, entityType: entity,
    entityId: id, action: `${entity}.${action}`, changes: { version } });
}

async function writeEditorial(tx: Tx, kind: Editorial, raw: unknown, record: { id: string; version: number } | null) {
  const parsed = kind === "services" ? serviceInput.parse(raw) : technologyInput.parse(raw);
  const blocks = prepareBlocks(parsed.blocks);
  await validateMedia(tx, parsed.coverAssetId, blocks, false);
  const fields = { title: parsed.title, slug: parsed.slug, summary: parsed.summary, position: parsed.position,
    coverAssetId: parsed.coverAssetId, publicAuthorized: parsed.publicAuthorized, version: (record?.version ?? 0) + 1, updatedAt: new Date() };
  if ("details" in parsed) {
    const [row] = record ? await tx.update(services).set({ ...fields, details: parsed.details }).where(eq(services.id, record.id)).returning()
      : await tx.insert(services).values({ ...fields, details: parsed.details }).returning();
    if (parsed.projectIds.length) {
      const selected = await tx.select({ id: projects.id }).from(projects)
        .where(and(inArray(projects.id, parsed.projectIds), isNull(projects.deletedAt))).for("key share");
      if (selected.length !== parsed.projectIds.length) throw new AppError("INVALID_CASE", 422, "部分关联案例已不可用，请重新选择。");
    }
    await tx.delete(projectServiceLinks).where(eq(projectServiceLinks.serviceId, row.id));
    if (parsed.projectIds.length) await tx.insert(projectServiceLinks).values(parsed.projectIds.map((projectId) => ({ serviceId: row.id, projectId })));
    await replaceBlocks(tx, kind, row.id, blocks);
    return row;
  }
  const [row] = record ? await tx.update(technologyModules).set({ ...fields, description: parsed.description })
    .where(eq(technologyModules.id, record.id)).returning()
    : await tx.insert(technologyModules).values({ ...fields, description: parsed.description }).returning();
  await replaceBlocks(tx, kind, row.id, blocks);
  return row;
}

async function writeDemo(tx: Tx, raw: unknown, record: { id: string; version: number } | null) {
  const { config, primaryAssetId, secondaryAssetId, ...data } = demoInput.parse(raw);
  await validateMedia(tx, data.coverAssetId, [], false);
  const useFirst = ["comparison", "model", "parameters"].includes(config.kind);
  const first = useFirst ? primaryAssetId : null;
  const second = config.kind === "comparison" ? secondaryAssetId : null;
  await validateDemoAssets(tx, config, first, second, false);
  if (data.technologyModuleId) {
    const [module] = await tx.select({ id: technologyModules.id }).from(technologyModules)
      .where(and(eq(technologyModules.id, data.technologyModuleId), isNull(technologyModules.deletedAt))).for("key share");
    if (!module) throw notFound();
  }
  const safe = config.kind === "embed" ? {
    ...config, source: parseStudioEmbed({ mode: "iframe", input: config.source }).sourceUrl,
  } : config;
  const { kind, ...settings } = safe;
  const values = { ...data, primaryAssetId: first, secondaryAssetId: second, demoKey: kind, settings, updatedAt: new Date(), version: (record?.version ?? 0) + 1 };
  const [row] = record ? await tx.update(interactiveDemos).set(values).where(eq(interactiveDemos.id, record.id)).returning()
    : await tx.insert(interactiveDemos).values(values).returning();
  return row;
}

export async function saveCapability(actor: StudioActor, kind: CapabilityKind, raw: unknown, id?: string, version?: number) {
  try {
    return await getStudioDatabase().transaction(async (tx) => {
      const prior = id ? await lockCapability(tx, kind, id, capabilityVersion.parse(version)) : null;
      if (prior?.status === "published") throw new ContentError("INVALID_STATE");
      const record = id && prior ? { id, version: prior.version } : null;
      const row = kind === "lab" ? await writeDemo(tx, raw, record) : await writeEditorial(tx, kind, raw, record);
      await audit(tx, actor, kind, row.id, id ? "update" : "create", row.version);
      return { id: row.id, version: row.version };
    });
  } catch (error) {
    if (error instanceof Error && error.cause instanceof Error && "code" in error.cause && error.cause.code === "23505") {
      throw new AppError("SLUG_TAKEN", 409, "此链接标识已被使用。");
    }
    throw error;
  }
}

export function transitionCapability(actor: StudioActor, kind: CapabilityKind, id: string, expectedVersion: number, action: "publish" | "hide") {
  return getStudioDatabase().transaction(async (tx) => {
    const locked = await lockCapability(tx, kind, id, expectedVersion);
    if (action === "hide" ? locked.status !== "published" : locked.status === "published") throw new ContentError("INVALID_STATE");
    if (action === "publish") {
      const record = await editorRecord(tx, kind, id);
      if (!record.publicAuthorized) throw new ContentError("PUBLIC_AUTHORIZATION_REQUIRED");
      await validateMedia(tx, record.coverAssetId, record.blocks ?? [], true);
      if (kind === "lab") {
        if (!record.config) throw new AppError("INVALID_DEMO", 422, "请选择体验方式并保存配置。");
        await validateDemoAssets(tx, record.config, record.primaryAssetId ?? null, record.secondaryAssetId ?? null, true);
      }
    }
    const table = tables[kind];
    const version = locked.version + 1;
    const now = new Date();
    await tx.update(table).set({ status: action === "publish" ? "published" : "hidden", version, updatedAt: now,
      ...(action === "publish" ? { publishedAt: now } : {}) }).where(eq(table.id, id));
    await audit(tx, actor, kind, id, action, version);
    return { version };
  });
}

async function publicBlocks(tx: Tx, kind: Editorial, id: string, coverId: string | null) {
  const blocks = await readBlocks(tx, kind, id);
  const assets = await readMedia(tx, coverId, blocks);
  return {
    coverAssetId: coverId && publiclyAvailable(assets.get(coverId)) ? coverId : null,
    blocks: blocks.filter((block) => blockAssets(block).every((id) => {
      const found = assets.get(id);
      return publiclyAvailable(found) && found.kind !== "archive" && mediaMatches(block, found);
    })),
  };
}

export function publicServices() {
  return getStudioDatabase().select({ title: services.title, summary: services.summary, slug: services.slug,
    coverAssetId: mediaAssets.id })
    .from(services).leftJoin(mediaAssets, and(eq(mediaAssets.id, services.coverAssetId), eq(mediaAssets.kind, "image"),
      eq(mediaAssets.status, "ready"), eq(mediaAssets.visibility, "public"), isNull(mediaAssets.deletedAt)))
    .where(publicFilter(services)).orderBy(asc(services.position), asc(services.id));
}

export async function publicService(slug: string) {
  if (!capabilitySlug.safeParse(slug).success) return null;
  return getStudioDatabase().transaction(async (tx) => {
    const [record] = await tx.select().from(services).where(and(publicFilter(services), eq(services.slug, slug)));
    if (!record) return null;
    const cases = await tx.select({ title: projects.title, slug: projects.slug, summary: projects.summary }).from(projectServiceLinks)
      .innerJoin(projects, eq(projects.id, projectServiceLinks.projectId))
      .where(and(eq(projectServiceLinks.serviceId, record.id), eq(projects.status, "published"),
        eq(projects.publicAuthorized, true), isNull(projects.deletedAt))).orderBy(asc(projects.position), asc(projects.id));
    return { title: record.title, summary: record.summary, slug, details: serviceOutline.parse(record.details), cases,
      ...await publicBlocks(tx, "services", record.id, record.coverAssetId) };
  }, order);
}

export function publicTechnologies() {
  return getStudioDatabase().transaction(async (tx) => {
    const rows = await tx.select().from(technologyModules).where(publicFilter(technologyModules))
      .orderBy(asc(technologyModules.position), asc(technologyModules.id));
    return Promise.all(rows.map(async ({ id, slug, title, summary, description, coverAssetId }) => ({
      slug, title, summary, description, ...await publicBlocks(tx, "technology", id, coverAssetId),
    })));
  }, order);
}

export function publicDemos() {
  return getStudioDatabase().transaction(async (tx) => {
    const rows = await tx.select().from(interactiveDemos).where(publicFilter(interactiveDemos))
      .orderBy(asc(interactiveDemos.position), asc(interactiveDemos.id));
    const result = [];
    for (const row of rows) {
      const parsed = demoConfiguration.safeParse({ ...row.settings, kind: row.demoKey });
      if (!parsed.success) continue;
      try { await validateDemoAssets(tx, parsed.data, row.primaryAssetId, row.secondaryAssetId, true); }
      catch (error) {
        if (error instanceof ContentError || error instanceof AppError) continue;
        throw error;
      }
      result.push({ slug: row.slug, title: row.title, summary: row.summary, config: parsed.data,
        primaryAssetId: row.primaryAssetId, secondaryAssetId: row.secondaryAssetId });
    }
    return result;
  }, order);
}
