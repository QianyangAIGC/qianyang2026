import "server-only";
import { and, asc, eq, ilike, isNull, or, sql } from "drizzle-orm";
import { getStudioDatabase } from "@/db/studio/client";
import { aiModels, aiProfiles, aiProfileVersions, aiProviders, projects } from "@/db/studio/schema";
import type { AdvisorCase } from "@/features/assistant/contracts";
import { profileFields } from "@/features/ai-profiles/contracts";

export async function publicAdvisorModes() {
  const rows = await getStudioDatabase().select({ key: aiProfiles.key, name: aiProfiles.name, versionName: aiProfileVersions.name,
    details: aiProfileVersions.responseFormat }).from(aiProfiles)
    .innerJoin(aiProfileVersions, eq(aiProfileVersions.profileId, aiProfiles.id))
    .innerJoin(aiModels, eq(aiModels.id, aiProfileVersions.modelId))
    .innerJoin(aiProviders, eq(aiProviders.id, aiModels.providerId))
    .where(and(eq(aiProfiles.enabled, true), eq(aiProfileVersions.status, "published"), eq(aiModels.enabled, true), eq(aiModels.kind, "chat"),
      eq(aiProviders.enabled, true), eq(aiProviders.driver, "openai_compatible"), sql`${aiProviders.gatewayConfig}->>'modelKey' = ${aiModels.modelKey}`,
      sql`${aiProfileVersions.responseFormat}->'publicMode' = 'true'::jsonb`)).orderBy(asc(aiProfiles.name));
  return rows.map(({ key, name, versionName, details }) => ({
    key, name: versionName ?? name, englishName: profileFields.shape.englishName.safeParse(details.englishName).data ?? "",
    welcome: profileFields.shape.welcome.safeParse(details.welcome).data ?? "",
    questions: profileFields.shape.questions.safeParse(details.questions).data ?? [],
  }));
}

export async function relatedAdvisorCases(message: string, page?: string): Promise<AdvisorCase[]> {
  const slug = page?.match(/^\/projects\/([a-z0-9-]+)$/)?.[1];
  const terms = [...new Set((message.match(/[A-Za-z0-9]{3,24}|\p{Script=Han}{2,}/gu) ?? []).flatMap((word) => {
    if (/^[A-Za-z0-9]/.test(word)) return [word];
    const letters = Array.from(word);
    return letters.slice(0, -1).map((letter, index) => letter + letters[index + 1]);
  }))].slice(0, 12);
  const matches = terms.map((term) => or(ilike(projects.title, `%${term}%`), ilike(projects.summary, `%${term}%`), ilike(projects.englishTitle, `%${term}%`)));
  if (!terms.length && !slug) return [];
  const rows = await getStudioDatabase().select({ title: projects.title, slug: projects.slug }).from(projects)
    .where(and(eq(projects.status, "published"), eq(projects.publicAuthorized, true), isNull(projects.deletedAt),
      or(slug ? eq(projects.slug, slug) : undefined, ...matches))).orderBy(
      ...(slug ? [sql`case when ${projects.slug} = ${slug} then 0 else 1 end`] : []),
      ...(matches.length ? [sql`(${sql.join(matches.map((match) => sql`case when ${match} then 1 else 0 end`), sql` + `)}) desc`] : []),
      asc(projects.position), asc(projects.id),
    ).limit(3);
  return rows.map((row) => ({ title: row.title, href: `/projects/${row.slug}` }));
}
