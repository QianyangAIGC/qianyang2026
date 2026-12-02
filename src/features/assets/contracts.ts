import { z } from "zod";

const mb = 1024 * 1024;
export const assetPartBytes = 8 * mb;
export const assetMaximumBytes = 190 * mb;
export const assetKinds = ["image", "video", "audio", "document", "model", "archive"] as const;
export const assetKindNames = { image: "图片", video: "视频", audio: "音频", document: "文档", model: "三维模型", archive: "工程附件" } as const;

export const assetFormats = {
  jpg: ["image", "image/jpeg", 30 * mb], jpeg: ["image", "image/jpeg", 30 * mb],
  png: ["image", "image/png", 30 * mb], webp: ["image", "image/webp", 30 * mb], avif: ["image", "image/avif", 30 * mb],
  mp4: ["video", "video/mp4", 190 * mb], webm: ["video", "video/webm", 190 * mb],
  mp3: ["audio", "audio/mpeg", 120 * mb], wav: ["audio", "audio/wav", 120 * mb],
  pdf: ["document", "application/pdf", 40 * mb], docx: ["document", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", 15 * mb],
  txt: ["document", "text/plain", 2 * mb], md: ["document", "text/markdown", 2 * mb], markdown: ["document", "text/markdown", 2 * mb],
  glb: ["model", "model/gltf-binary", 190 * mb], gltf: ["model", "model/gltf+json", 16 * mb],
  zip: ["archive", "application/zip", 190 * mb], blend: ["archive", "application/octet-stream", 190 * mb],
  uasset: ["archive", "application/octet-stream", 190 * mb], umap: ["archive", "application/octet-stream", 190 * mb],
  fbx: ["archive", "application/octet-stream", 190 * mb], obj: ["archive", "application/octet-stream", 190 * mb],
} as const satisfies Record<string, readonly [typeof assetKinds[number], string, number]>;

export function getAssetFormat(fileName: string) {
  const extension = fileName.split(".").at(-1)?.toLowerCase() ?? "";
  if (!fileName.includes(".") || !Object.hasOwn(assetFormats, extension)) return null;
  const ext = extension as keyof typeof assetFormats;
  const [kind, mime, maximum] = assetFormats[ext];
  return { ext, kind, mime, maximum };
}

export const assetAccept = Object.keys(assetFormats).map((extension) => `.${extension}`).join(",");
const cleanLabel = (max: number) => z.string().trim().min(1).max(max).refine((value) => !Array.from(value).some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127));
export const assetMetadataSchema = z.strictObject({
  name: cleanLabel(160),
  category: cleanLabel(48).nullable(),
  tags: z.array(cleanLabel(32)).max(12).transform((values) => [...new Set(values)]),
  visibility: z.enum(["public", "private"]),
});
export const assetStartSchema = z.strictObject({
  uploadToken: z.uuid(), fileName: cleanLabel(240).refine((value) => !/[\\/]/u.test(value)),
  size: z.number().int().positive().max(assetMaximumBytes), authorizedArchive: z.boolean().default(false),
});
export const assetQuerySchema = z.object({
  q: z.string().trim().max(100).default(""),
  category: z.string().trim().max(48).default(""),
  tag: z.string().trim().max(32).default(""),
  kind: z.enum(["all", ...assetKinds]).default("all"),
  visibility: z.enum(["all", "public", "private"]).default("all"),
  page: z.coerce.number().int().min(1).max(10000).default(1),
});

export type AssetMetadata = z.infer<typeof assetMetadataSchema>;
export type AssetKind = typeof assetKinds[number];
export type AssetQuery = z.infer<typeof assetQuerySchema>;
export type AssetRow = AssetMetadata & {
  id: string; kind: AssetKind; fileName: string; mime: string;
  size: number; createdAt: string;
};
export type AssetPage = { rows: AssetRow[]; page: number; pageSize: number; total: number };
export type AssetReference = { module: string; id: string };
export type UploadTicket = { id: string; partBytes: number; uploadedParts: number[]; ready: boolean };
