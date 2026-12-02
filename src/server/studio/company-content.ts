import "server-only";
import { and, asc, eq, inArray, isNull, notInArray, sql } from "drizzle-orm";
import { getStudioDatabase, type StudioDatabase } from "@/db/studio/client";
import { auditLogs, companyHonors, companyProfiles, mediaAssets, teamMembers } from "@/db/studio/schema";
import { companyInput, type CompanyInput } from "@/features/brand/contracts";
import { AppError } from "@/server/errors";
import type { StudioActor } from "./contracts";

export type BrandTransaction = Parameters<Parameters<StudioDatabase["transaction"]>[0]>[0];
type AssetKind = typeof mediaAssets.$inferSelect["kind"];
export const brandConflict = () => new AppError("CONTENT_CHANGED", 409, "资料已被更新，请刷新页面后重试。");

export async function requireBrandAssets(tx: BrandTransaction, selections: { id: string | null; kinds: AssetKind[]; internal?: boolean }[]) {
  const configured = selections.flatMap((entry) => entry.id ? [{ ...entry, id: entry.id }] : []);
  if (!configured.length) return;
  const found = await tx.select({ id: mediaAssets.id, kind: mediaAssets.kind, visibility: mediaAssets.visibility }).from(mediaAssets).where(and(
    inArray(mediaAssets.id, configured.map((entry) => entry.id)),
    eq(mediaAssets.status, "ready"), isNull(mediaAssets.deletedAt),
  )).for("share");
  const assets = new Map(found.map((item) => [item.id, item]));
  if (configured.some((entry) => {
    const item = assets.get(entry.id);
    return !item || !entry.kinds.includes(item.kind) || (!entry.internal && item.visibility !== "public");
  })) {
    throw new AppError("INVALID_PUBLIC_ASSET", 422, "请选择已就绪、已获公开授权且格式符合要求的素材。");
  }
}

export async function readCompany(publicOnly = false): Promise<CompanyInput | null> {
  return getStudioDatabase().transaction(async (tx) => {
    const [company] = await tx.select().from(companyProfiles).where(eq(companyProfiles.key, "primary"));
    if (!company) return null;
    const team = await tx.select().from(teamMembers).where(and(eq(teamMembers.companyId, company.id),
      publicOnly ? eq(teamMembers.visible, true) : undefined)).orderBy(asc(teamMembers.position), asc(teamMembers.id));
    const honors = await tx.select().from(companyHonors).where(and(eq(companyHonors.companyId, company.id),
      publicOnly ? eq(companyHonors.visible, true) : undefined)).orderBy(asc(companyHonors.position), asc(companyHonors.id));
    const ids = [company.logoAssetId, company.featureAssetId, ...team.map((person) => person.portraitAssetId),
      ...honors.map((honor) => honor.certificateAssetId)].filter((id): id is string => !!id);
    const assets = publicOnly && ids.length ? await tx.select({ id: mediaAssets.id }).from(mediaAssets).where(and(
      inArray(mediaAssets.id, ids), eq(mediaAssets.status, "ready"), eq(mediaAssets.visibility, "public"), isNull(mediaAssets.deletedAt),
    )) : [];
    const visible = new Set(assets.map((asset) => asset.id));
    const asset = (id: string | null) => !publicOnly || (id && visible.has(id)) ? id : null;
    return {
      name: company.name, summary: company.summary, description: company.description, version: company.version,
      logoAssetId: asset(company.logoAssetId), featureAssetId: asset(company.featureAssetId),
      capabilities: company.capabilities, milestones: company.milestones, workflow: company.workflow,
      team: team.map((person) => ({
        id: person.id, name: person.name, jobTitle: person.jobTitle, biography: person.biography,
        portraitAssetId: asset(person.portraitAssetId), visible: person.visible,
      })),
      honors: honors.map((honor) => ({
        id: honor.id, title: honor.title, issuer: honor.issuer, awardedAt: honor.awardedAt?.toISOString().slice(0, 10) ?? null,
        certificateAssetId: asset(honor.certificateAssetId), visible: honor.visible,
      })),
    };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}

export async function saveCompany(actor: StudioActor, input: unknown) {
  const { version, team, honors, ...fields } = companyInput.parse(input);
  return getStudioDatabase().transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(1937010068, 8)`);
    const [before] = await tx.select({ id: companyProfiles.id, version: companyProfiles.version }).from(companyProfiles)
      .where(eq(companyProfiles.key, "primary")).for("update");
    if ((before?.version ?? 0) !== version) throw brandConflict();
    await requireBrandAssets(tx, [
      { id: fields.logoAssetId, kinds: ["image"] }, { id: fields.featureAssetId, kinds: ["image"] },
      ...team.map((person) => ({ id: person.portraitAssetId, kinds: ["image"] as AssetKind[], internal: !person.visible })),
      ...honors.map((honor) => ({ id: honor.certificateAssetId, kinds: ["document", "image"] as AssetKind[], internal: !honor.visible })),
    ]);
    const next = { ...fields, version: version + 1, updatedAt: new Date() };
    const [company] = before ? await tx.update(companyProfiles).set(next).where(eq(companyProfiles.id, before.id)).returning({ id: companyProfiles.id })
      : await tx.insert(companyProfiles).values(next).returning({ id: companyProfiles.id });
    const personIds = team.flatMap((entry) => entry.id ? [entry.id] : []);
    const honorIds = honors.flatMap((entry) => entry.id ? [entry.id] : []);
    await tx.delete(teamMembers).where(and(eq(teamMembers.companyId, company.id), personIds.length ? notInArray(teamMembers.id, personIds) : undefined));
    await tx.delete(companyHonors).where(and(eq(companyHonors.companyId, company.id), honorIds.length ? notInArray(companyHonors.id, honorIds) : undefined));
    for (const [position, person] of team.entries()) {
      const { id, ...values } = person;
      const row = { ...values, companyId: company.id, position, updatedAt: new Date() };
      if (id) {
        const [updated] = await tx.update(teamMembers).set(row).where(and(eq(teamMembers.id, id), eq(teamMembers.companyId, company.id))).returning({ id: teamMembers.id });
        if (!updated) throw brandConflict();
      } else await tx.insert(teamMembers).values(row);
    }
    for (const [position, honor] of honors.entries()) {
      const { id, awardedAt, ...values } = honor;
      const row = { ...values, awardedAt: awardedAt ? new Date(awardedAt) : null, companyId: company.id, position, updatedAt: new Date() };
      if (id) {
        const [updated] = await tx.update(companyHonors).set(row).where(and(eq(companyHonors.id, id), eq(companyHonors.companyId, company.id))).returning({ id: companyHonors.id });
        if (!updated) throw brandConflict();
      } else await tx.insert(companyHonors).values(row);
    }
    await tx.insert(auditLogs).values({
      actorId: actor.userId, requestId: actor.requestId, action: "company.update", entityType: "company",
      entityId: company.id, changes: { version: next.version },
    });
    return { version: next.version };
  });
}
