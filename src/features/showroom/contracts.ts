import { z } from "zod";
import { projectFields } from "@/features/admin/contracts";

export const modelCategories = {
  character: "三维角色", prop: "道具", architecture: "建筑", environment: "环境场景", product: "产品模型", ue: "UE 工程",
} as const;
export const modelCategory = z.enum(["character", "prop", "architecture", "environment", "product", "ue"]);
export type ModelCategory = z.infer<typeof modelCategory>;
export const modelSlug = projectFields.shape.slug;
const text = (limit: number) => z.string().trim().max(limit);
const angle = z.number().finite().min(-360).max(360);
const coordinate = z.number().finite().min(-5).max(5);
const rotation = z.tuple([angle, angle, angle]);
const location = z.tuple([coordinate, coordinate, coordinate]);
export const modelBackground = z.enum(["sand", "stone", "ink"]);
export const modelEnvironment = z.enum(["studio", "soft", "neutral"]);
export const backgrounds = { sand: "暖米白", stone: "石灰色", ink: "墨黑" } as const;
export const environments = { studio: "摄影棚 HDRI", soft: "柔和 HDRI", neutral: "中性照明" } as const;
export const viewerSettings = z.strictObject({
  yaw: angle.default(35),
  pitch: z.number().finite().min(-80).max(80).default(18),
  distance: z.number().finite().min(0.85).max(3).default(1.2),
  rotation: rotation.default([0, 0, 0]),
  environment: modelEnvironment.default("studio"),
  intensity: z.number().finite().min(0.1).max(2).default(1),
  background: modelBackground.default("sand"),
  autoRotate: z.boolean().default(false),
  defaultAnimation: text(160).default(""),
  hotspots: z.array(z.strictObject({
    label: text(80).min(1), detail: text(500), location,
  })).max(12).default([]),
});
export type ViewerSettings = z.infer<typeof viewerSettings>;
export const defaultViewer = viewerSettings.parse({});

export const modelInput = z.strictObject({
  title: projectFields.shape.title,
  slug: modelSlug,
  summary: projectFields.shape.summary,
  position: projectFields.shape.position,
  category: modelCategory,
  mediaAssetId: z.uuid(),
  posterAssetId: z.uuid().nullable(),
  previewVideoId: z.uuid().nullable(),
  engineeringAssetId: z.uuid().nullable(),
  engineeringDownload: z.boolean(),
  publicAuthorized: z.boolean(),
  software: z.array(text(64).min(1)).max(12),
  faceCount: z.number().int().nonnegative().max(100_000_000).nullable(),
  materialNotes: text(4000),
  parameters: z.array(z.strictObject({ name: text(100).min(1), value: text(500).min(1) })).max(30),
  viewer: viewerSettings,
  projectIds: z.array(z.uuid()).max(24).transform((ids) => [...new Set(ids)]),
}).refine((data) => !data.engineeringDownload || !!data.engineeringAssetId, { path: ["engineeringAssetId"], message: "请选择经过授权的原始工程文件。" });
export type ModelInput = z.infer<typeof modelInput>;
export type ModelRow = Pick<ModelInput, "title" | "slug" | "category" | "position" | "publicAuthorized"> & {
  id: string; status: "draft" | "published" | "hidden"; version: number;
};
export type ModelEditorRecord = ModelRow & ModelInput;
