import "server-only";
import { randomUUID } from "node:crypto";
import { and, asc, eq, exists, gt, lt, lte, or } from "drizzle-orm";
import { getStudioDatabase } from "@/db/studio/client";
import { knowledgeChunks, knowledgeDocuments, knowledgeDocumentVersions, knowledgeJobs } from "@/db/studio/schema";
import { AppError } from "@/server/errors";
import { knowledgeAdapter } from "./adapter";

const maxAttempts = 3;

export async function processOneKnowledgeJob(signal: AbortSignal) {
  signal.throwIfAborted();
  const db = getStudioDatabase();
  const job = await db.transaction(async (tx) => {
    const now = new Date();
    const [selected] = await tx.select().from(knowledgeJobs).where(or(
      and(eq(knowledgeJobs.status, "queued"), lte(knowledgeJobs.availableAt, now)),
      and(eq(knowledgeJobs.status, "running"), lt(knowledgeJobs.leaseUntil, now)),
    )).orderBy(asc(knowledgeJobs.availableAt), asc(knowledgeJobs.id)).limit(1).for("update", { skipLocked: true });
    if (!selected) return null;
    const [leased] = await tx.update(knowledgeJobs).set({
      status: "running", leaseToken: randomUUID(), leaseUntil: new Date(now.getTime() + 60_000),
      attempts: selected.attempts + 1, updatedAt: now,
    }).where(eq(knowledgeJobs.id, selected.id)).returning();
    return leased;
  });
  if (!job?.leaseToken) return false;

  const removing = job.kind === "remove";
  const ownership = () => and(eq(knowledgeJobs.id, job.id), eq(knowledgeJobs.leaseToken, job.leaseToken!),
    eq(knowledgeJobs.status, "running"), gt(knowledgeJobs.leaseUntil, new Date()));
  const progress = async (amount: number) => {
    await db.update(knowledgeDocuments).set({ indexState: "processing", progress: amount, updatedAt: new Date() })
      .where(and(eq(knowledgeDocuments.id, job.documentId), eq(knowledgeDocuments.version, job.documentVersion),
        eq(knowledgeDocuments.enabled, true), exists(db.select({ id: knowledgeJobs.id }).from(knowledgeJobs).where(ownership()))));
  };

  let prepared: Awaited<ReturnType<typeof knowledgeAdapter.index>> | undefined;
  let failure: { code: string; message: string } | undefined;
  try {
    if (job.attempts > maxAttempts) throw new AppError("KNOWLEDGE_JOB_EXPIRED", 503, "任务多次超时，请检查工作进程后重试。");
    if (!removing) {
      await progress(15);
      const taskSignal = AbortSignal.any([signal, AbortSignal.timeout(45_000)]);
      prepared = await knowledgeAdapter.index({ documentId: job.documentId, documentVersion: job.documentVersion,
        signal: taskSignal, onParsedSource: () => progress(45) });
      taskSignal.throwIfAborted();
    }
  } catch (error) {
    failure = error instanceof AppError ? { code: error.code, message: error.message }
      : { code: "KNOWLEDGE_JOB_FAILED", message: "未能读取或解析文档，请检查文件与存储后重试。" };
  }

  await db.transaction(async (tx) => {
    const [doc] = await tx.select().from(knowledgeDocuments).where(eq(knowledgeDocuments.id, job.documentId)).for("update");
    const [lease] = await tx.select({ id: knowledgeJobs.id }).from(knowledgeJobs).where(ownership()).for("update");
    if (!lease) return;
    const current = doc && !doc.deletedAt && doc.version === job.documentVersion && doc.enabled !== removing;
    if (!current) {
      await tx.update(knowledgeJobs).set({ status: "cancelled", updatedAt: new Date() }).where(eq(knowledgeJobs.id, job.id));
      return;
    }
    const now = new Date();
    if (failure) {
      await tx.update(knowledgeDocuments).set({ indexState: removing ? doc.indexState : "failed", failure: failure.message, updatedAt: now })
        .where(eq(knowledgeDocuments.id, doc.id));
    } else {
      await tx.delete(knowledgeChunks).where(eq(knowledgeChunks.documentId, doc.id));
      if (prepared) {
        await tx.insert(knowledgeChunks).values(prepared.chunks.map((chunk) => ({ ...chunk, documentId: doc.id, version: doc.version })));
        await tx.update(knowledgeDocumentVersions).set({ indexedAt: now, chunkCount: prepared.chunks.length, remoteDocumentId: prepared.remoteDocumentId })
          .where(and(eq(knowledgeDocumentVersions.documentId, doc.id), eq(knowledgeDocumentVersions.version, doc.version)));
      }
      await tx.update(knowledgeDocuments).set({ indexedVersion: removing ? null : doc.version, progress: removing ? 0 : 100,
        indexState: removing ? "disabled" : "indexed", failure: null, updatedAt: now,
        ...(removing && doc.indexState === "deleting" ? { deletedAt: now } : {}) }).where(eq(knowledgeDocuments.id, doc.id));
    }
    await tx.update(knowledgeJobs).set({ status: failure ? "failed" : "succeeded", errorCode: failure?.code ?? null,
      leaseToken: null, leaseUntil: null, updatedAt: now }).where(eq(knowledgeJobs.id, job.id));
  });
  return true;
}
