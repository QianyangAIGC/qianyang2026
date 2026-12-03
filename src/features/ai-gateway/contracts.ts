import { z } from "zod";
import type { KnowledgeCitation } from "@/features/knowledge/contracts";
import { pagePath, profileKey } from "@/features/ai-profiles/contracts";

export const protocols = {
  coze_bot: "Coze Bot", coze_workflow: "Coze Workflow",
  openai_compatible: "OpenAI Compatible", custom_http: "Custom HTTP",
} as const;
export const drivers = z.enum(["coze_bot", "coze_workflow", "openai_compatible", "custom_http"]);
export type Driver = z.infer<typeof drivers>;
const field = z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,39}$/)
  .refine((name) => !["constructor", "prototype"].includes(name));
const output = z.string().max(150).refine((value) => {
  const names = value.split(".");
  return names.length <= 6 && names.every((name) => field.safeParse(name).success);
});
const cozeId = z.string().regex(/^\d{6,32}$/);
export const providerInput = z.strictObject({
  title: z.string().trim().min(1).max(100), driver: drivers,
  baseUrl: z.url().max(250),
  endpoint: z.string().regex(/^\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+$/).max(160),
  secretRef: z.string().regex(/^STUDIO_AI_KEY_[A-Z][A-Z0-9_]{0,60}$/),
  modelKey: z.string().trim().regex(/^[A-Za-z0-9._:/-]{1,120}$/),
  botId: cozeId.or(z.literal("")).default(""), workflowId: cozeId.or(z.literal("")).default(""),
  temperature: z.number().finite().min(0).max(2), maxTokens: z.number().int().min(32).max(4096),
  timeoutMs: z.number().int().min(3000).max(90000), streaming: z.boolean(),
  dailyLimit: z.number().int().min(1).max(10000), concurrency: z.number().int().min(1).max(20),
  inputField: field.default("input"), outputField: output.default("output"),
}).superRefine((config, ctx) => {
  if (config.driver === "coze_bot" && !config.botId) ctx.addIssue({ code: "custom", path: ["botId"], message: "请输入 Bot ID。" });
  if (config.driver === "coze_workflow" && !config.workflowId) ctx.addIssue({ code: "custom", path: ["workflowId"], message: "请输入 Workflow ID。" });
});
export type ProviderConfig = z.infer<typeof providerInput>;
export const providerApiKey = z.string().regex(/^[!-~]{12,512}$/);
export type ProviderRecord = { id: string; version: number; enabled: boolean; isDefault: boolean; keyConfigured: boolean;
  keyStored: boolean;
  lastVerified: string; today: number; success: number; failed: number; measuredTokens: number; config: ProviderConfig };
export const chatInput = z.strictObject({ sessionId: z.uuid().optional(), message: z.string().trim().min(1).max(2000),
  profileKey: profileKey.optional(), pagePath: pagePath.optional(), regenerate: z.boolean().optional(),
});
export type GatewayReply = { requestId: string; sessionId: string; model: string; text: string; inputTokens: number | null; outputTokens: number | null;
  citations?: KnowledgeCitation[]; profileVersion?: number };
