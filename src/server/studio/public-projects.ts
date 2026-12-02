import "server-only";
import { and, asc, count, eq, exists, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import { getStudioDatabase } from "@/db/studio/client";
import { icons, mediaAssets, projectCategories, projectCategoryLinks, projects } from "@/db/studio/schema";
import { readPublishedProject } from "./project-content";

export function readPublicProject(slug: string) {
  return readPublishedProject(getStudioDatabase(), slug);
}

export async function readPublicProjects({ category, featured, projectIds, page, q }: { category?: string; featured?: boolean; projectIds?: string[]; page: number; q?: string }) {
  const db = getStudioDatabase();
  return db.transaction(async (tx) => {
    const categories = await tx.select({ slug: projectCategories.slug, name: projectCategories.name, icon: icons.registryKey })
      .from(projectCategories).leftJoin(icons, and(eq(projectCategories.iconId, icons.id), eq(icons.enabled, true)))
      .where(eq(projectCategories.enabled, true)).orderBy(asc(projectCategories.position), asc(projectCategories.id));
    const inCategory = category ? exists(tx.select({ id: projectCategoryLinks.projectId }).from(projectCategoryLinks)
      .innerJoin(projectCategories, eq(projectCategoryLinks.categoryId, projectCategories.id))
      .where(and(eq(projectCategoryLinks.projectId, projects.id), eq(projectCategories.enabled, true), eq(projectCategories.slug, category)))) : undefined;
    const pattern = q ? `%${q.replace(/[\\%_]/g, (char) => "\\" + char)}%` : null;
    const filter = and(eq(projects.status, "published"), eq(projects.publicAuthorized, true), isNull(projects.deletedAt),
      featured ? eq(projects.featured, true) : undefined, projectIds ? projectIds.length ? inArray(projects.id, projectIds) : sql`false` : undefined, inCategory, pattern ? or(
        ilike(projects.title, pattern), ilike(projects.englishTitle, pattern), ilike(projects.summary, pattern), ilike(projects.slug, pattern),
        sql`exists (select 1 from unnest(${projects.tags}) as term where term ilike ${pattern})`,
      ) : undefined);
    const [{ total }] = await tx.select({ total: count() }).from(projects).where(filter);
    const pageSize = 12;
    const currentPage = Math.max(1, Math.min(Math.ceil(total / pageSize), page));
    const rows = await tx.select({
      id: projects.id, slug: projects.slug, title: projects.title, englishTitle: projects.englishTitle, summary: projects.summary,
      coverAssetId: mediaAssets.id, featured: projects.featured,
    }).from(projects).leftJoin(mediaAssets, and(eq(projects.coverAssetId, mediaAssets.id),
      eq(mediaAssets.kind, "image"), eq(mediaAssets.status, "ready"), eq(mediaAssets.visibility, "public"), isNull(mediaAssets.deletedAt)))
      .where(filter).orderBy(asc(projects.position), asc(projects.id)).limit(pageSize).offset((currentPage - 1) * pageSize);
    const assignments = rows.length ? await tx.select({ id: projectCategoryLinks.projectId, name: projectCategories.name })
      .from(projectCategoryLinks).innerJoin(projectCategories, eq(projectCategoryLinks.categoryId, projectCategories.id))
      .where(and(eq(projectCategories.enabled, true), inArray(projectCategoryLinks.projectId, rows.map((row) => row.id))))
      .orderBy(asc(projectCategories.position), asc(projectCategories.id)) : [];
    const byProject = Map.groupBy(assignments, (item) => item.id);
    return {
      rows: (projectIds ? rows.toSorted((a, b) => projectIds.indexOf(a.id) - projectIds.indexOf(b.id)) : rows)
        .map(({ id, ...row }) => ({ ...row, categories: (byProject.get(id) ?? []).map((entry) => entry.name) })),
      categories, total, page: currentPage, pageSize,
    };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}
