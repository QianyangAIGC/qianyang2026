import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import { getStudioDatabase } from "@/db/studio/client";
import { aiProfiles, aiProfileVersions, knowledgeDocumentVersions, mediaAssets } from "@/db/studio/schema";
import { knowledgeMaximumBytes, type KnowledgeCitation } from "@/features/knowledge/contracts";
import { createAssetStorage } from "@/server/storage/assets";
import { AppError } from "@/server/errors";
import type { KnowledgeAdapter } from "../contracts";
import { parseKnowledgeFile, searchTerms } from "./parse";
import { missing } from "./service";
import { revisionFields } from "../ai/profiles";

export async function readActiveKnowledgeProfile(profileKey: string, preview?: { profileId: string; versionId: string }) {
  const [row] = await getStudioDatabase().select({ revision: aiProfileVersions, name: aiProfiles.name })
    .from(aiProfiles).innerJoin(aiProfileVersions, eq(aiProfileVersions.profileId, aiProfiles.id))
    .where(preview ? and(eq(aiProfiles.id, preview.profileId), eq(aiProfileVersions.id, preview.versionId))
      : and(eq(aiProfiles.key, profileKey), eq(aiProfiles.enabled, true), eq(aiProfileVersions.status, "published")));
  if (!row) throw new AppError("KNOWLEDGE_PROFILE_UNAVAILABLE", 404, "回答范式或指定版本不可用。");
  return { ...revisionFields(row.revision, row.name), id: row.revision.id, profileId: row.revision.profileId, version: row.revision.version };
}

export const knowledgeAdapter: KnowledgeAdapter = {
  async index({ documentId, documentVersion, signal, onParsedSource }) {
    const [asset] = await getStudioDatabase().select({
      provider: mediaAssets.provider, bucket: mediaAssets.bucket, objectKey: mediaAssets.objectKey,
      bytes: mediaAssets.sizeBytes, mime: mediaAssets.mimeType,
    }).from(knowledgeDocumentVersions).innerJoin(mediaAssets, eq(knowledgeDocumentVersions.sourceAssetId, mediaAssets.id))
      .where(and(eq(knowledgeDocumentVersions.documentId, documentId), eq(knowledgeDocumentVersions.version, documentVersion),
        eq(mediaAssets.kind, "document"), eq(mediaAssets.status, "ready"), eq(mediaAssets.visibility, "private"), isNull(mediaAssets.deletedAt)));
    if (!asset || asset.bytes > BigInt(knowledgeMaximumBytes)) throw missing();
    const store = await createAssetStorage(asset);
    const stream = await store.read(asset.objectKey);
    const abort = () => stream.destroy(new Error("Knowledge reading aborted"));
    signal.addEventListener("abort", abort, { once: true });
    const parts: Buffer[] = [];
    let size = 0;
    try {
      signal.throwIfAborted();
      for await (const bytes of stream) {
        size += bytes.length;
        if (size > knowledgeMaximumBytes || size > Number(asset.bytes)) throw missing();
        parts.push(bytes);
      }
      if (size !== Number(asset.bytes)) throw missing();
      await onParsedSource();
      return { chunks: await parseKnowledgeFile(asset.mime, Buffer.concat(parts), signal), remoteDocumentId: null };
    } finally {
      signal.removeEventListener("abort", abort);
      stream.destroy();
    }
  },
  async search({ query, scope, baseId, profileVersionId, preview, limit, signal }) {
    const lexemes = searchTerms(query).slice(0, 30);
    if (!lexemes.length) return [];
    signal.throwIfAborted();
    const visibility = scope.type === "public" ? sql`b.visibility = 'public' AND d.public_authorized`
      : sql`EXISTS (SELECT 1 FROM studio.knowledge_base_access AS acl
          INNER JOIN studio.users AS u ON u.id = acl.user_id AND u.disabled_at IS NULL
          WHERE acl.base_id = b.id AND acl.user_id = ${scope.userId})`;
    const previewAllowed = preview && scope.type === "internal";
    const profile = profileVersionId ? sql`AND EXISTS (
      SELECT 1 FROM studio.ai_profile_knowledge as pk
      JOIN studio.ai_profile_versions as pv ON pv.id = pk.profile_version_id ${previewAllowed ? sql`` : sql`AND pv.status = 'published'`}
      JOIN studio.ai_profiles as p ON p.id = pv.profile_id ${previewAllowed ? sql`` : sql`AND p.enabled`}
      WHERE pk.knowledge_base_id = b.id AND pk.profile_version_id = ${profileVersionId}
    )` : sql``;
    const tsQuery = sql`to_tsquery('simple'::regconfig, ${lexemes.join(" | ")})`;
    const result = await getStudioDatabase().execute<KnowledgeCitation>(sql`
      SELECT c.document_id AS "documentId", c.version, c.page, d.title, m.file_name AS "fileName",
        c.excerpt, (
          ts_rank_cd(to_tsvector('simple'::regconfig, c.terms), ${tsQuery}, 32)
          + CASE WHEN strpos(lower(c.excerpt), lower(${query})) > 0 THEN 1.0 ELSE 0.0 END
        )::float8 AS score
      FROM studio.knowledge_chunks AS c
      JOIN studio.knowledge_document_versions AS v ON v.document_id = c.document_id AND v.version = c.version
      JOIN studio.knowledge_documents AS d ON d.id = c.document_id AND d.indexed_version = c.version
      JOIN studio.knowledge_bases AS b ON b.id = d.knowledge_base_id
      JOIN studio.media_assets AS m ON m.id = v.source_asset_id
      WHERE b.enabled AND d.enabled AND d.deleted_at IS NULL AND m.deleted_at IS NULL AND m.status = 'ready' AND m.visibility = 'private'
        AND ${visibility} ${baseId ? sql`AND b.id = ${baseId}` : sql``} ${profile}
        AND to_tsvector('simple'::regconfig, c.terms) @@ ${tsQuery}
      ORDER BY score DESC, c.document_id, c.ordinal
      LIMIT ${Math.min(12, limit)}
    `);
    signal.throwIfAborted();
    return result.rows;
  },
};
