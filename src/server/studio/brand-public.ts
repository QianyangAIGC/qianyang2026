import "server-only";
import { connection } from "next/server";
import { defaultBrandName } from "@/features/brand/contracts";
import { cache } from "react";
import { and, asc, eq, isNull } from "drizzle-orm";
import { getStudioDatabase } from "@/db/studio/client";
import { technologyModules } from "@/db/studio/schema";
import { createSiteConfigService } from "./site-config";

export const readWebsite = cache(() => createSiteConfigService(getStudioDatabase()).getPublicConfig());

export async function readBrandName() {
  await connection();
  return process.env.STUDIO_DATABASE_URL ? (await readWebsite())?.siteTitle || defaultBrandName : defaultBrandName;
}

export async function brandMetadata(label: string) {
  return { title: `${label} · ${await readBrandName()}` };
}

export async function readPublicTechnologies(limit = 40) {
  return getStudioDatabase().select({
    slug: technologyModules.slug, title: technologyModules.title,
    summary: technologyModules.summary, description: technologyModules.description,
  }).from(technologyModules)
    .where(and(eq(technologyModules.status, "published"), eq(technologyModules.publicAuthorized, true), isNull(technologyModules.deletedAt)))
    .orderBy(asc(technologyModules.position), asc(technologyModules.id)).limit(limit);
}
