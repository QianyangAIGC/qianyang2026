import "server-only";
import { and, desc, eq, gt, sql } from "drizzle-orm";
import { getStudioDatabase } from "@/db/studio/client";
import { auditLogs, leads } from "@/db/studio/schema";
import { leadInput } from "@/features/leads/contracts";
import { AppError } from "@/server/errors";
import { limitPublic, type VisitorActor } from "./public-access";
import type { StudioActor } from "./contracts";

export async function submitLead(actor: VisitorActor, raw: unknown) {
  const { submissionId, contact, organization, contactName, requirement, projectType, budget, deliveryDate, summary } = leadInput.parse(raw);
  const db = getStudioDatabase();
  const filter = and(eq(leads.submissionOwner, actor.visitorHash), eq(leads.submissionId, submissionId));
  const [previous] = await db.select({ id: leads.id }).from(leads).where(filter);
  if (previous) return previous;
  await limitPublic(actor, "lead");
  const consentAt = new Date();
  const expiresAt = new Date(consentAt.getTime() + 180 * 86_400_000);
  const email = contact.includes("@") ? contact : null;
  const [created] = await db.insert(leads).values({ submissionId, submissionOwner: actor.visitorHash, contactName, organization,
    requirement, projectType, budget, deliveryDate: deliveryDate || null, summary: summary || null, email, phone: email ? null : contact,
    consentAt, expiresAt }).onConflictDoNothing({ target: [leads.submissionOwner, leads.submissionId] }).returning({ id: leads.id });
  if (created) return created;
  const [existing] = await db.select({ id: leads.id }).from(leads).where(filter);
  if (!existing) throw new AppError("LEAD_UNAVAILABLE", 503, "暂时无法接收，请重试。");
  return existing;
}

export async function listLeads(status?: (typeof leads.$inferSelect)["status"], page = 1) {
  const rows = await getStudioDatabase().select({
    id: leads.id, contactName: leads.contactName, email: leads.email, phone: leads.phone, organization: leads.organization,
    projectType: leads.projectType, status: leads.status, requirement: leads.requirement, budget: leads.budget, deliveryDate: leads.deliveryDate,
    summary: leads.summary, updatedAt: leads.updatedAt, createdAt: leads.createdAt,
  }).from(leads).where(and(gt(leads.expiresAt, new Date()), status ? eq(leads.status, status) : undefined))
    .orderBy(desc(leads.createdAt), desc(leads.id)).limit(31).offset((page - 1) * 30);
  return { rows: rows.slice(0, 30).map(({ createdAt, updatedAt, ...row }) => ({ ...row, createdAt: createdAt.toISOString(), updatedAt: updatedAt.toISOString() })),
    hasNext: rows.length > 30 };
}

export async function changeLead(actor: StudioActor, id: string, status: (typeof leads.$inferSelect)["status"], expectedAt: Date) {
  return getStudioDatabase().transaction(async (tx) => {
    const [row] = await tx.update(leads).set({ status, updatedAt: new Date(Math.max(Date.now(), expectedAt.getTime() + 1)) })
      .where(and(eq(leads.id, id), gt(leads.expiresAt, new Date()), sql`date_trunc('milliseconds', ${leads.updatedAt}) = ${expectedAt.toISOString()}::timestamptz`))
      .returning({ id: leads.id, updatedAt: leads.updatedAt });
    if (!row) throw new AppError("LEAD_CONFLICT", 409, "需求已过期或被其他管理员更新，请刷新。");
    await tx.insert(auditLogs).values({ actorId: actor.userId, requestId: actor.requestId, action: "lead.status", entityType: "lead", entityId: id,
      changes: { status } });
    return row;
  });
}
