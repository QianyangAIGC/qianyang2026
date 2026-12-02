import "server-only";
import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { getStudioDatabase } from "@/db/studio/client";
import { auditLogs, icons, navigationItems, projects, siteSettingRevisions, siteSettings } from "@/db/studio/schema";
import { presentationInput, showreelMode, siteInput, type SiteInput } from "@/features/brand/contracts";
import { isStudioIconName } from "@/lib/studio-icon-keys";
import { AppError } from "@/server/errors";
import type { StudioActor } from "./contracts";
import { brandConflict, requireBrandAssets, type BrandTransaction } from "./company-content";
import { parseStudioEmbed } from "./assets/embed";

type Site = typeof siteSettings.$inferSelect;
const missing = () => new AppError("SITE_MISSING", 503, "请先运行企业站点迁移。");

async function settingsRow(tx: BrandTransaction, lock = false) {
  const query = tx.select().from(siteSettings).where(eq(siteSettings.key, "primary"));
  const [row] = lock ? await query.for("update") : await query;
  if (!row) throw missing();
  return row;
}

async function snapshot(tx: BrandTransaction, site: Site): Promise<SiteInput> {
  const navigation = await tx.select().from(navigationItems).where(isNull(navigationItems.parentId))
    .orderBy(asc(navigationItems.area), asc(navigationItems.position), asc(navigationItems.id));
  return {
    version: site.version, siteTitle: site.siteTitle, defaultDescription: site.defaultDescription, heroTitle: site.heroTitle,
    heroAssetId: site.heroAssetId, showreelAssetId: site.showreelAssetId, showreelUrl: site.showreelUrl,
    email: site.email ?? "", socialLinks: site.socialLinks, logoAssetId: site.logoAssetId, faviconAssetId: site.faviconAssetId,
    ogAssetId: site.ogAssetId, presentation: presentationInput.parse(site.presentation),
    navigation: navigation.map(({ id, label, href, iconId, position, enabled, area }) =>
      ({ id, label, href, iconId, position, enabled, area: area === "footer" ? "footer" : "header" })),
  };
}

export function readBrandSettings() {
  return getStudioDatabase().transaction(async (tx) => snapshot(tx, await settingsRow(tx)), { isolationLevel: "repeatable read", accessMode: "read only" });
}

const projectFilter = and(eq(projects.status, "published"), eq(projects.publicAuthorized, true), isNull(projects.deletedAt));

export async function readSettingsWorkspace() {
  return getStudioDatabase().transaction(async (tx) => {
    const site = await settingsRow(tx);
    const live = await snapshot(tx, site);
    const [draft] = await tx.select({ id: siteSettingRevisions.id, snapshot: siteSettingRevisions.snapshot }).from(siteSettingRevisions)
      .where(and(eq(siteSettingRevisions.siteId, site.id), eq(siteSettingRevisions.published, false)))
      .orderBy(desc(siteSettingRevisions.version)).limit(1);
    const history = await tx.select({ id: siteSettingRevisions.id, version: siteSettingRevisions.version, createdAt: siteSettingRevisions.createdAt }).from(siteSettingRevisions)
      .where(and(eq(siteSettingRevisions.siteId, site.id), eq(siteSettingRevisions.published, true))).orderBy(desc(siteSettingRevisions.version)).limit(30);
    const candidates = await tx.select({ id: projects.id, title: projects.title }).from(projects).where(projectFilter).orderBy(asc(projects.title));
    return { live, draft: draft && draft.snapshot.version === live.version ? { id: draft.id, data: siteInput.parse(draft.snapshot) } : null,
      history: history.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() })), candidates };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}

export async function readSettingsRevision(id: string) {
  const [row] = await getStudioDatabase().select({ snapshot: siteSettingRevisions.snapshot }).from(siteSettingRevisions).where(eq(siteSettingRevisions.id, id));
  if (!row) throw new AppError("SITE_REVISION_NOT_FOUND", 404, "配置版本不存在。");
  return siteInput.parse(row.snapshot);
}

async function validate(tx: BrandTransaction, input: SiteInput) {
  const { navigation, presentation, showreelUrl } = input;
  const source = showreelUrl ? parseStudioEmbed({ mode: showreelMode(showreelUrl), input: showreelUrl }).sourceUrl : "";
  await requireBrandAssets(tx, [
    { id: input.heroAssetId, kinds: ["image", "video", "model"] }, { id: input.showreelAssetId, kinds: ["video"] },
    { id: input.logoAssetId, kinds: ["image"] }, { id: input.faviconAssetId, kinds: ["image"] }, { id: input.ogAssetId, kinds: ["image"] },
    ...presentation.heroSlides.map((id) => ({ id, kinds: ["image" as const] })),
  ]);
  const iconIds = [...new Set([...navigation, ...presentation.focus].flatMap((item) => item.iconId ? [item.iconId] : []))];
  if (iconIds.length) {
    const found = await tx.select({ key: icons.registryKey }).from(icons).where(and(eq(icons.enabled, true), inArray(icons.id, iconIds)));
    if (found.length !== iconIds.length || found.some((icon) => !isStudioIconName(icon.key))) {
      throw new AppError("INVALID_ICON", 422, "请选择已启用的注册图标。");
    }
  }
  if (presentation.featuredIds?.length) {
    const featured = [...new Set(presentation.featuredIds)];
    const found = await tx.select({ id: projects.id }).from(projects).where(and(projectFilter, inArray(projects.id, featured)));
    if (found.length !== featured.length) throw new AppError("SITE_PROJECT_UNAVAILABLE", 422, "请选择已获公开授权的发布作品。");
  }
  return { ...input, showreelUrl: source };
}

async function revision(tx: BrandTransaction, actor: StudioActor, site: Site, value: SiteInput, published: boolean) {
  const [last] = await tx.select({ version: siteSettingRevisions.version }).from(siteSettingRevisions)
    .where(eq(siteSettingRevisions.siteId, site.id)).orderBy(desc(siteSettingRevisions.version)).limit(1);
  const version = (last?.version ?? 0) + 1;
  const [row] = await tx.insert(siteSettingRevisions).values({ siteId: site.id, version, published, snapshot: value, createdBy: actor.userId })
    .returning({ id: siteSettingRevisions.id });
  return row;
}

async function publish(tx: BrandTransaction, actor: StudioActor, current: Site, value: SiteInput, action: string) {
  const checked = await validate(tx, value);
  const [existing] = await tx.select({ id: siteSettingRevisions.id }).from(siteSettingRevisions)
    .where(and(eq(siteSettingRevisions.siteId, current.id), eq(siteSettingRevisions.published, true))).limit(1);
  if (!existing) await revision(tx, actor, current, await snapshot(tx, current), true);
  const { navigation, ...fields } = checked;
  const now = new Date();
  for (const { id, ...item } of navigation) {
    const [updated] = await tx.update(navigationItems).set({ ...item, updatedAt: now })
      .where(and(eq(navigationItems.id, id), isNull(navigationItems.parentId))).returning({ id: navigationItems.id });
    if (!updated) throw brandConflict();
  }
  const version = current.version + 1;
  await tx.update(siteSettings).set({ ...fields, email: fields.email || null, version, updatedAt: now, updatedBy: actor.userId }).where(eq(siteSettings.id, current.id));
  await revision(tx, actor, current, { ...checked, version }, true);
  await tx.insert(auditLogs).values({ actorId: actor.userId, requestId: actor.requestId, action, entityType: "site_settings",
    entityId: current.id, changes: { version } });
  return { version };
}

export function saveBrandSettings(actor: StudioActor, input: unknown) {
  const data = siteInput.parse(input);
  return getStudioDatabase().transaction(async (tx) => {
    const current = await settingsRow(tx, true);
    if (current.version !== data.version) throw brandConflict();
    if (typeof input === "object" && input !== null) {
      if (!Object.hasOwn(input, "presentation")) data.presentation = presentationInput.parse(current.presentation);
      if (!Object.hasOwn(input, "logoAssetId")) data.logoAssetId = current.logoAssetId;
      if (!Object.hasOwn(input, "faviconAssetId")) data.faviconAssetId = current.faviconAssetId;
      if (!Object.hasOwn(input, "ogAssetId")) data.ogAssetId = current.ogAssetId;
    }
    return publish(tx, actor, current, data, "site.update");
  });
}

export function saveSettingsDraft(actor: StudioActor, input: unknown) {
  const value = siteInput.parse(input);
  return getStudioDatabase().transaction(async (tx) => {
    const current = await settingsRow(tx, true);
    if (current.version !== value.version) throw brandConflict();
    const row = await revision(tx, actor, current, await validate(tx, value), false);
    await tx.insert(auditLogs).values({ actorId: actor.userId, requestId: actor.requestId, action: "site.draft", entityType: "site_settings",
      entityId: current.id, changes: { revision: row.id } });
    return row;
  });
}

export function applySettingsRevision(actor: StudioActor, id: string, expectedVersion: number, restore: boolean) {
  return getStudioDatabase().transaction(async (tx) => {
    const current = await settingsRow(tx, true);
    if (current.version !== expectedVersion) throw brandConflict();
    const [row] = await tx.select().from(siteSettingRevisions).where(and(eq(siteSettingRevisions.id, id),
      eq(siteSettingRevisions.siteId, current.id), eq(siteSettingRevisions.published, restore)));
    if (!row || !restore && row.snapshot.version !== current.version) throw brandConflict();
    return publish(tx, actor, current, siteInput.parse(row.snapshot), restore ? "site.restore" : "site.publish");
  });
}
