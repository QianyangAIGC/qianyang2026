import { z } from "zod";
import { contentBlockSchema, type ContentBlock } from "@/features/studio-content/blocks";

export const adminUsername = z.string().max(100).transform((value) => value.trim().normalize("NFKC").toLowerCase())
  .pipe(z.string().regex(/^[a-z0-9][a-z0-9_.-]{2,63}$/, "请输入有效的管理员用户名"));
export const adminLogin = z.strictObject({
  username: adminUsername,
  password: z.string().min(1).max(256),
});

export const projectFields = z.strictObject({
  title: z.string().trim().min(1, "请输入作品名称").max(200),
  slug: z.string().max(120).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "仅使用小写字母、数字和单个连字符"),
  summary: z.string().trim().max(2000, "简介不能超过 2000 字"),
  coverAssetId: z.uuid().nullable(),
  position: z.number().int().min(0).max(1_000_000),
});
export const expectedVersion = z.number().int().min(1).max(2_147_483_646);
const shortList = z.array(z.string().trim().min(1).max(64)).max(24).transform((values) => [...new Set(values)]);
export const projectDetails = z.strictObject({
  englishTitle: z.string().trim().max(200),
  customerName: z.string().trim().max(160),
  customerPublic: z.boolean(),
  publicAuthorized: z.boolean(),
  productionDate: z.iso.date().nullable(),
  tools: shortList,
  projectRole: z.string().trim().max(120),
  tags: shortList,
  featured: z.boolean(),
  categoryIds: z.array(z.uuid()).max(20).transform((ids) => [...new Set(ids)]),
});
export const projectEditorInput = projectFields.extend(projectDetails.partial().shape)
  .extend({ blocks: z.array(contentBlockSchema).max(100).optional() });
export const categoryFields = z.strictObject({
  name: z.string().trim().min(1).max(100),
  slug: projectFields.shape.slug,
  position: projectFields.shape.position,
  iconId: z.uuid().nullable(),
  enabled: z.boolean(),
});
export const projectQuery = z.object({
  q: z.string().trim().max(100).default(""),
  status: z.enum(["all", "draft", "published", "hidden"]).default("all"),
  page: z.coerce.number().int().min(1).max(10000).default(1),
});

export type ProjectFields = z.infer<typeof projectFields>;
export type ProjectRow = ProjectFields & { id: string; status: "draft" | "published" | "hidden"; version: number; publicAuthorized: boolean };
export type ProjectEditorData = ProjectRow & z.infer<typeof projectDetails> & { blocks: ContentBlock[] };
export type CategoryFields = z.infer<typeof categoryFields>;
export type CategoryRow = CategoryFields & { id: string; iconKey: string | null };
export type CategoryIcon = { id: string; label: string; key: string };
export type ProjectQuery = z.infer<typeof projectQuery>;
export type ProjectPage = { rows: ProjectRow[]; total: number; page: number; pageSize: number };
export type MediaOption = { id: string; fileName: string; visibility: "public" | "private" };
