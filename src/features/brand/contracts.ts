import { z } from "zod";

const text = (limit: number) => z.string().trim().max(limit);
const short = text(120).min(1);
const assetId = z.uuid().nullable();
const position = z.number().int().min(0).max(1_000_000);
const version = z.number().int().min(0).max(2_147_483_646);
export const navigationHref = text(2048).refine((value) => {
  if (/[\s\\]/u.test(value) || Array.from(value).some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)) return false;
  if (value.startsWith("/") && !value.startsWith("//")) return true;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch { return false; }
}, "请输入站内路径或 HTTPS 地址。");
const publicHttps = navigationHref.refine((value) => value.startsWith("https://"), "请使用 HTTPS 地址。");
const lines = z.array(z.strictObject({ title: short, detail: text(1400) })).max(24);

const teamMember = z.strictObject({
  id: z.uuid().optional(), name: short, jobTitle: short, biography: text(2500),
  portraitAssetId: assetId, visible: z.boolean(),
});
const honor = z.strictObject({
  id: z.uuid().optional(), title: short, issuer: short, awardedAt: z.iso.date().nullable(),
  certificateAssetId: assetId, visible: z.boolean(),
});

export const companyInput = z.strictObject({
  version, name: short, summary: text(360), description: text(12000), logoAssetId: assetId, featureAssetId: assetId,
  capabilities: lines, milestones: lines, workflow: lines, team: z.array(teamMember).max(24), honors: z.array(honor).max(24),
});
export type CompanyInput = z.infer<typeof companyInput>;

export const socialLinksSchema = z.array(z.strictObject({ label: short, href: publicHttps })).max(12);
const navRow = z.strictObject({
  id: z.uuid(), label: short, href: navigationHref, iconId: assetId, position, enabled: z.boolean(), area: z.enum(["header", "footer"]),
});
export const defaultBrandName = "AIGC Studio";
export function followsCompanyName(siteTitle: string, mode?: "company" | "custom") {
  return mode ? mode === "company" : siteTitle === defaultBrandName;
}

export const presentationInput = z.strictObject({
  brandNameMode: z.enum(["company", "custom"]).optional(),
  accent: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#E87E22"),
  heroSubtitle: text(500).default(""), homeIntro: text(1800).default(""),
  heroSlides: z.array(z.uuid()).max(5).default([]),
  focus: z.array(z.strictObject({ title: short, detail: text(200), href: navigationHref, iconId: assetId })).max(4).default([]),
  blocks: z.array(z.strictObject({ title: short, detail: text(2000), href: navigationHref.or(z.literal("")) })).max(12).default([]),
  featuredIds: z.array(z.uuid()).max(3).nullable().default(null),
  phone: text(100).default(""), address: text(300).default(""),
  businessTitle: text(120).default(""), businessText: text(1000).default(""),
  footerText: text(500).default(""),
  seoTitle: text(120).default(""), seoDescription: text(500).default(""),
  robotsIndex: z.boolean().default(true),
});
export type Presentation = z.infer<typeof presentationInput>;
export const siteInput = z.strictObject({
  version, siteTitle: short, defaultDescription: text(500),
  heroTitle: text(150).min(1).refine((value) => value.split("\n").length <= 4, "主标题最多四行。"),
  heroAssetId: assetId, showreelAssetId: assetId,
  showreelUrl: text(8000), email: z.union([z.email(), z.literal("")]), socialLinks: socialLinksSchema,
  navigation: z.array(navRow).max(40),
  logoAssetId: assetId.optional().default(null), faviconAssetId: assetId.optional().default(null),
  ogAssetId: assetId.optional().default(null),
  presentation: presentationInput.optional().default(() => presentationInput.parse({})),
});
export type SiteInput = z.infer<typeof siteInput>;
export type BrandNavigation = { href: string; label: string; area: "header" | "footer"; iconKey: string | null };

export function showreelMode(value: string) {
  return /^https:\/\/[^\s]+\.(?:mp4|webm)(?:[?#]|$)/i.test(value) ? "video" as const : "iframe" as const;
}
