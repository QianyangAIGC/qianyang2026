import { z } from "zod";
import { normalizeEmbedUrl } from "@/features/assets/embed";

const shared = {
  schemaVersion: z.literal(1),
  position: z.number().int().min(0).max(10000),
};
const assetId = z.uuid();
const caption = z.string().trim().max(240).optional();
const text = z.string().trim().min(1).max(10000);
const label = z.string().trim().min(1).max(120);
const safeLink = z.string().trim().max(1800).refine((url) => !!normalizeEmbedUrl(url, "link"));

const inline = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("text"), text: z.string().min(1).max(12000),
    marks: z.array(z.strictObject({ type: z.enum(["bold", "italic", "strike", "underline", "code"]) })).max(5).optional(),
  }),
  z.strictObject({ type: z.literal("hardBreak") }),
]);
export const richDocument = z.strictObject({
  type: z.literal("doc"),
  content: z.array(z.strictObject({ type: z.literal("paragraph"), content: z.array(inline).max(150).optional() })).min(1).max(100),
});
export type RichDocument = z.infer<typeof richDocument>;

export const blockRegistry = {
  text: z.strictObject({ ...shared, kind: z.literal("text"), config: z.strictObject({ text }) }),
  quote: z.strictObject({
    ...shared,
    kind: z.literal("quote"),
    config: z.strictObject({ text, attribution: z.string().trim().max(160).optional() }),
  }),
  image: z.strictObject({
    ...shared,
    kind: z.literal("image"),
    mediaAssetId: assetId,
    config: z.strictObject({ alt: z.string().trim().min(1).max(240), caption }),
  }),
  video: z.strictObject({ ...shared, kind: z.literal("video"), mediaAssetId: assetId, config: z.strictObject({ caption }) }),
  model: z.strictObject({ ...shared, kind: z.literal("model"), mediaAssetId: assetId, config: z.strictObject({ caption }) }),
  download: z.strictObject({
    ...shared,
    kind: z.literal("download"),
    mediaAssetId: assetId,
    config: z.strictObject({ label: z.string().trim().min(1).max(120) }),
  }),
  rich_text: z.strictObject({ ...shared, kind: z.literal("rich_text"), config: z.strictObject({ document: richDocument }) }),
  heading: z.strictObject({ ...shared, kind: z.literal("heading"), config: z.strictObject({ text: label, level: z.union([z.literal(2), z.literal(3)]) }) }),
  gallery: z.strictObject({ ...shared, kind: z.literal("gallery"), assetIds: z.array(assetId).min(1).max(12), config: z.strictObject({ caption }) }),
  video_embed: z.strictObject({ ...shared, kind: z.literal("video_embed"), config: z.strictObject({ title: label, source: z.string().trim().min(1).max(8000) }) }),
  model_3d: z.strictObject({ ...shared, kind: z.literal("model_3d"), mediaAssetId: assetId, config: z.strictObject({ caption }) }),
  comparison: z.strictObject({ ...shared, kind: z.literal("comparison"), assetIds: z.tuple([assetId, assetId]),
    config: z.strictObject({ before: label, after: label }) }),
  workflow: z.strictObject({ ...shared, kind: z.literal("workflow"),
    config: z.strictObject({ steps: z.array(z.strictObject({ title: label, detail: z.string().trim().max(800) })).min(1).max(16) }) }),
  specification: z.strictObject({ ...shared, kind: z.literal("specification"),
    config: z.strictObject({ rows: z.array(z.strictObject({ label, value: z.string().trim().min(1).max(500) })).min(1).max(24) }) }),
  code: z.strictObject({ ...shared, kind: z.literal("code"),
    config: z.strictObject({ language: z.string().trim().max(48), text: z.string().min(1).max(12000) }) }),
  external_link: z.strictObject({ ...shared, kind: z.literal("external_link"), config: z.strictObject({ label, url: safeLink }) }),
  divider: z.strictObject({ ...shared, kind: z.literal("divider"), config: z.strictObject({}) }),
} as const;

export const contentBlockSchema = z.discriminatedUnion("kind", [
  blockRegistry.text, blockRegistry.quote, blockRegistry.image, blockRegistry.video,
  blockRegistry.model, blockRegistry.download,
  blockRegistry.rich_text, blockRegistry.heading, blockRegistry.gallery, blockRegistry.video_embed,
  blockRegistry.model_3d, blockRegistry.comparison, blockRegistry.workflow, blockRegistry.specification,
  blockRegistry.code, blockRegistry.external_link, blockRegistry.divider,
]);

export type ContentBlock = z.infer<typeof contentBlockSchema>;
export type BlockKind = ContentBlock["kind"];
export type Block<K extends BlockKind> = Extract<ContentBlock, { kind: K }>;
export type BlockConfig<K extends BlockKind> = Block<K>["config"];

export function blockAssets(block: ContentBlock): string[] {
  if ("assetIds" in block) return block.assetIds;
  return "mediaAssetId" in block ? [block.mediaAssetId] : [];
}
