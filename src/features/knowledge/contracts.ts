import { z } from "zod";

export const knowledgeMaximumBytes = 16 * 1024 * 1024;
export const knowledgeStates = {
  pending: "等待处理", processing: "正在处理", indexed: "已索引", failed: "处理失败",
  disabled: "已停用", deleting: "正在删除",
} as const;
export type KnowledgeState = keyof typeof knowledgeStates;
const title = z.string().trim().min(1).max(120);
const key = z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(60);
export const knowledgeBaseInput = z.strictObject({
  title, key, visibility: z.enum(["public", "private"]), enabled: z.boolean(),
  userIds: z.array(z.uuid()).max(100).transform((ids) => [...new Set(ids)]),
});
export const knowledgeDocumentInput = z.strictObject({
  baseId: z.uuid(), sourceAssetId: z.uuid(), title, enabled: z.boolean(), publicAuthorized: z.boolean(),
});
export const knowledgeSearchInput = z.strictObject({
  query: z.string().trim().min(2).max(300), scope: z.enum(["public", "internal"]),
  baseId: z.uuid().optional(), profileKey: key.optional(),
});
export type KnowledgeScope = { type: "public" } | { type: "internal"; userId: string };
export type KnowledgeCitation = { documentId: string; version: number; page: number | null; title: string;
  fileName: string; excerpt: string; score: number };
export type KnowledgeBaseRecord = z.infer<typeof knowledgeBaseInput> & { id: string; version: number };
export type KnowledgeDocumentRecord = z.infer<typeof knowledgeDocumentInput> & {
  id: string; version: number; stateVersion: number; indexedVersion: number | null; state: KnowledgeState;
  progress: number; failure: string | null; fileName: string; remoteDocumentId: string | null;
};
export type KnowledgeRevision = { version: number; fileName: string; createdAt: string; indexedAt: string | null;
  chunkCount: number; remoteDocumentId: string | null };
