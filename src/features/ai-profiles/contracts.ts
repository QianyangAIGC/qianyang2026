import { z } from "zod";

export const profileKey = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(60);
export const pagePath = z.string().regex(/^\/(?:[a-z0-9-]+(?:\/[a-z0-9-]+)?)?$/).max(160);
const field = (length: number) => z.string().trim().max(length);
const forbiddenRole = /学生.{0,6}(?:导师|辅导|助教)|课程.{0,5}(?:辅导|助教)|作业.{0,5}(?:点评|批改|辅导)|student tutor|course tutoring|homework (?:coach|reviewer|tutor)/i;
const enterpriseRole = (text: string) => !forbiddenRole.test(text);
const title = field(120).min(1).refine(enterpriseRole);
export const profileFields = z.strictObject({
  englishName: field(120).refine(enterpriseRole).default(""), role: field(500).refine(enterpriseRole).default(""),
  structure: field(1600).default(""), style: field(800).default(""), welcome: field(500).default(""),
  questions: z.array(field(250).min(1)).max(8).default([]),
  prohibitions: z.array(field(250).min(1)).max(12).default([]),
  publicMode: z.boolean().default(false),
});
export const draftInput = profileFields.extend({
  name: title, iconId: z.uuid().nullable(), modelId: z.uuid().nullable(),
  systemPrompt: field(8000).min(1),
  examples: z.array(z.strictObject({ question: field(400).min(1), answer: field(1000).min(1) })).max(5),
  knowledgeIds: z.array(z.uuid()).max(20).transform((ids) => [...new Set(ids)]),
});
export const createProfileInput = draftInput.extend({ key: profileKey });
export const profileAction = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("publish"), versionId: z.uuid() }),
  z.strictObject({ action: z.literal("rollback"), versionId: z.uuid() }),
  z.strictObject({ action: z.literal("disable"), versionId: z.uuid() }),
  z.strictObject({ action: z.literal("copy"), versionId: z.uuid(), key: profileKey, name: title }),
]);
export type ProfileDraft = z.infer<typeof draftInput>;
export type ProfileRevision = ProfileDraft & { id: string; version: number; status: "draft" | "published" | "hidden";
  publishedAt: string | null; createdAt: string; restoredFromId: string | null };
export type ProfileSummary = { id: string; key: string; name: string; enabled: boolean; publishedVersion: number | null; latestVersion: number | null };
