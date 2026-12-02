import "server-only";
import { and, isNotNull, lt, sql } from "drizzle-orm";
import type { StudioDatabase } from "@/db/studio/client";
import { aiGatewayRuns, chatSessions, leads, publicRequestLimits } from "@/db/studio/schema";

export async function purgeExpiredPublicData(db: StudioDatabase, now = new Date()) {
  return db.transaction(async (tx) => {
    const expiredLeads = await tx.delete(leads).where(lt(leads.expiresAt, now));
    const expiredSessions = await tx.delete(chatSessions).where(and(isNotNull(chatSessions.visitorHash),
      lt(chatSessions.expiresAt, now), sql`not exists (
        select 1 from ${aiGatewayRuns} where ${aiGatewayRuns.sessionId} = ${chatSessions.id}
        and ${aiGatewayRuns.status} = 'running' and ${aiGatewayRuns.leaseUntil} > ${now.toISOString()}::timestamptz
      )`));
    const expiredLimits = await tx.delete(publicRequestLimits).where(lt(publicRequestLimits.bucket, new Date(now.getTime() - 172_800_000)));
    return { leads: expiredLeads.rowCount, sessions: expiredSessions.rowCount, limits: expiredLimits.rowCount };
  });
}
