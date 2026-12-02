import "server-only";
import { and, asc, count, desc, eq, ilike, isNull, or, sql } from "drizzle-orm";
import { getStudioDatabase } from "@/db/studio/client";
import { aiModels, aiProfileVersions, aiProfiles, aiProviders, knowledgeBases, mediaAssets, modelAssets, projects } from "@/db/studio/schema";
import type { ProjectPage, ProjectQuery } from "@/features/admin/contracts";

export async function readAdminDashboard() {
  const db = getStudioDatabase();
  return db.transaction(async (tx) => {
    const [projectCounts] = await tx.select({
      total: count(),
      published: sql<number>`count(*) filter (where ${projects.status} = 'published')::int`,
    }).from(projects).where(isNull(projects.deletedAt));
    const [assets] = await tx.select({ total: count() }).from(mediaAssets).where(isNull(mediaAssets.deletedAt));
    const [models] = await tx.select({ total: count() }).from(modelAssets).where(isNull(modelAssets.deletedAt));
    const [knowledge] = await tx.select({ total: count() }).from(knowledgeBases);
    const [providers] = await tx.select({ total: count() }).from(aiProviders).where(eq(aiProviders.enabled, true));
    const [profiles] = await tx.select({ total: count() }).from(aiProfiles)
      .innerJoin(aiProfileVersions, eq(aiProfileVersions.profileId, aiProfiles.id))
      .innerJoin(aiModels, eq(aiModels.id, aiProfileVersions.modelId))
      .innerJoin(aiProviders, eq(aiProviders.id, aiModels.providerId))
      .where(and(eq(aiProfiles.enabled, true), eq(aiProfileVersions.status, "published"),
        eq(aiModels.enabled, true), eq(aiModels.kind, "chat"), eq(aiProviders.enabled, true)));
    return {
      projectTotal: projectCounts.total, publishedTotal: projectCounts.published,
      assetTotal: assets.total, modelTotal: models.total, knowledgeTotal: knowledge.total,
      ai: { enabledProviders: providers.total, availableProfiles: profiles.total },
    };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}

const pattern = (input: string) => `%${input.replace(/[\\%_]/g, (character) => "\\" + character)}%`;

export async function readAdminProjectPage({ q, status, page }: ProjectQuery): Promise<ProjectPage> {
  const pageSize = 12;
  const where = and(
    isNull(projects.deletedAt),
    status === "all" ? undefined : eq(projects.status, status),
    q ? or(ilike(projects.title, pattern(q)), ilike(projects.englishTitle, pattern(q)), ilike(projects.slug, pattern(q))) : undefined,
  );
  return getStudioDatabase().transaction(async (tx) => {
    const [{ total }] = await tx.select({ total: count() }).from(projects).where(where);
    const currentPage = Math.max(1, Math.min(page, Math.ceil(total / pageSize)));
    const rows = await tx.select({
      id: projects.id, title: projects.title, slug: projects.slug, summary: projects.summary,
      coverAssetId: projects.coverAssetId, position: projects.position, status: projects.status, version: projects.version,
      publicAuthorized: projects.publicAuthorized,
    }).from(projects).where(where).orderBy(asc(projects.position), desc(projects.updatedAt), asc(projects.id))
      .limit(pageSize).offset((currentPage - 1) * pageSize);
    return { rows, total, page: currentPage, pageSize };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}
