import { z } from "zod";
import { contentBlockSchema, type ContentBlock } from "@/features/studio-content/blocks";
import { expectedVersion, projectFields } from "@/features/admin/contracts";

export const capabilityKind = z.enum(["services", "technology", "lab"]);
export type CapabilityKind = z.infer<typeof capabilityKind>;
export const capabilityTitles = { services: "企业服务", technology: "技术能力", lab: "互动体验" } satisfies Record<CapabilityKind, string>;
export const capabilityVersion = expectedVersion;
export const capabilitySlug = projectFields.shape.slug;
export const capabilityStatus = z.enum(["draft", "published", "hidden"]);
const text = (max: number) => z.string().trim().max(max);
const title = text(120).min(1);
const list = z.array(text(500).min(1)).max(24).default([]);
const steps = z.array(z.strictObject({ title, detail: text(1000) })).max(16);

export const serviceOutline = z.strictObject({
  description: text(12000).default(""),
  scenes: list,
  offerings: list,
  workflow: steps.default([]),
  deliverables: list,
  strengths: list,
});
export type ServiceOutline = z.infer<typeof serviceOutline>;

export const demoStyles = {
  comparison: "图片前后对比", model: "交互式 3D 模型", workflow: "制作流程演示", ai_workflow: "AI 工作流展示",
  parameters: "曝光参数演示", embed: "第三方工具嵌入", live_ai: "实时 AI 镜头构思",
} as const;
export const demoConfiguration = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("comparison"), before: title, after: title }),
  z.strictObject({ kind: z.literal("model") }),
  z.strictObject({ kind: z.literal("workflow"), steps: steps.min(1) }),
  z.strictObject({ kind: z.literal("ai_workflow"), steps: steps.min(1) }),
  z.strictObject({ kind: z.literal("parameters"), initial: z.number().int().min(-2).max(2) }),
  z.strictObject({ kind: z.literal("embed"), source: text(8000).min(1), authorized: z.literal(true) }),
  z.strictObject({ kind: z.literal("live_ai") }),
]);
export type DemoConfiguration = z.infer<typeof demoConfiguration>;
export type DemoKind = DemoConfiguration["kind"];

const common = projectFields.extend({ publicAuthorized: z.boolean() });
const blocks = z.array(contentBlockSchema).max(100);
const ids = z.array(z.uuid()).max(24).transform((values) => [...new Set(values)]);
export const serviceInput = common.extend({ details: serviceOutline, blocks, projectIds: ids });
export const technologyInput = common.extend({ description: text(12000), blocks });
export const demoInput = common.extend({
  config: demoConfiguration, primaryAssetId: z.uuid().nullable(), secondaryAssetId: z.uuid().nullable(),
  technologyModuleId: z.uuid().nullable(),
});
export type CapabilityFields = z.infer<typeof common>;
export type CapabilityRow = Pick<CapabilityFields, "slug" | "title" | "position" | "publicAuthorized"> & {
  id: string; status: z.infer<typeof capabilityStatus>; version: number;
};
export type CapabilityRecord = CapabilityFields & {
  id: string; status: CapabilityRow["status"]; version: number;
  description?: string; details?: ServiceOutline; blocks?: ContentBlock[]; projectIds?: string[];
  config?: DemoConfiguration; primaryAssetId?: string | null; secondaryAssetId?: string | null; technologyModuleId?: string | null;
};
export type ContentOption = { id: string; title: string };
