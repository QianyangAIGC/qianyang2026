import "server-only";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import type { StudioDatabase } from "@/db/studio/client";
import { companyProfiles, icons, mediaAssets, navigationItems, siteSettings } from "@/db/studio/schema";
import { resolveStudioIconName } from "@/lib/studio-icon-keys";
import type { SiteConfigService } from "./contracts";
import { followsCompanyName, navigationHref, presentationInput, showreelMode, socialLinksSchema } from "@/features/brand/contracts";
import { normalizeEmbedUrl } from "@/features/assets/embed";

export function createSiteConfigService(db: StudioDatabase): SiteConfigService {
  return {
    async getPublicConfig(preview) {
      return db.transaction(async (tx) => {
        const settings = preview ?? (await tx.select().from(siteSettings).where(eq(siteSettings.key, "primary")))[0];
        if (!settings) return null;
        const [company] = await tx.select({ name: companyProfiles.name, logoAssetId: companyProfiles.logoAssetId })
          .from(companyProfiles).where(eq(companyProfiles.key, "primary"));
        const logoId = settings.logoAssetId ?? company?.logoAssetId ?? null;
        const liveNavigation = preview ? [] : await tx.select({
          id: navigationItems.id, parentId: navigationItems.parentId, label: navigationItems.label, href: navigationItems.href,
          area: navigationItems.area, key: icons.registryKey,
        }).from(navigationItems).leftJoin(icons, and(eq(icons.id, navigationItems.iconId), eq(icons.enabled, true)))
          .where(eq(navigationItems.enabled, true)).orderBy(asc(navigationItems.position), asc(navigationItems.id));
        const presentation = presentationInput.safeParse(settings.presentation).data ?? presentationInput.parse({});
        const wanted = [...new Set([...presentation.focus.map((item) => item.iconId), ...(preview?.navigation.map((item) => item.iconId) ?? [])]
          .filter((id): id is string => !!id))];
        const found = wanted.length ? await tx.select({ id: icons.id, key: icons.registryKey }).from(icons)
          .where(and(eq(icons.enabled, true), inArray(icons.id, wanted))) : [];
        const iconKeys = Object.fromEntries(found.map(({ id, key }) => [id, resolveStudioIconName(key)]));
        const navigation = preview ? preview.navigation.filter((item) => item.enabled).toSorted((a, b) => a.position - b.position || a.id.localeCompare(b.id))
          .map((item) => ({ ...item, parentId: null, key: item.iconId ? iconKeys[item.iconId] : null })) : liveNavigation;

        const mediaIds = [...new Set([logoId, settings.ogAssetId, settings.faviconAssetId, settings.heroAssetId,
          settings.showreelAssetId, ...presentation.heroSlides].filter((id): id is string => id !== null))];
        const media = mediaIds.length ? await tx.select({ id: mediaAssets.id, kind: mediaAssets.kind, mime: mediaAssets.mimeType })
          .from(mediaAssets).where(and(inArray(mediaAssets.id, mediaIds), eq(mediaAssets.status, "ready"),
            eq(mediaAssets.visibility, "public"), isNull(mediaAssets.deletedAt))) : [];
        const available = new Map(media.map((asset) => [asset.id, asset]));
        const assetById = (id: string | null) => id ? available.get(id) : undefined;
        const publicImage = (id: string | null) => assetById(id)?.kind === "image" ? id : null;
        const hero = assetById(settings.heroAssetId);
        const video = assetById(settings.showreelAssetId);
        const social = socialLinksSchema.safeParse(settings.socialLinks);

        return {
          siteTitle: followsCompanyName(settings.siteTitle, presentation.brandNameMode) ? company?.name || settings.siteTitle : settings.siteTitle,
          defaultDescription: settings.defaultDescription,
          logoAssetId: publicImage(logoId),
          ogAssetId: publicImage(settings.ogAssetId),
          faviconAssetId: publicImage(settings.faviconAssetId),
          heroTitle: settings.heroTitle,
          hero: hero && (hero.kind === "image" || hero.kind === "video" || hero.kind === "model")
            ? { id: hero.id, kind: hero.kind, mime: hero.mime } : null,
          showreelAssetId: video?.kind === "video" ? video.id : null,
          showreelUrl: settings.showreelUrl ? normalizeEmbedUrl(settings.showreelUrl, showreelMode(settings.showreelUrl))?.sourceUrl ?? "" : "",
          email: z.email().safeParse(settings.email).data ?? null,
          socialLinks: social.success ? social.data : [],
          presentation: { ...presentation, focusIcons: iconKeys,
            heroSlides: presentation.heroSlides.filter((id) => publicImage(id) !== null) },
          navigation: navigation.flatMap((item) => {
            if (item.parentId || !navigationHref.safeParse(item.href).success) return [];
            const area = item.area === "header" ? "header" as const : "footer" as const;
            return [{ label: item.label, href: item.href, area, iconKey: item.key ? resolveStudioIconName(item.key) : null }];
          }),
        };
      }, { isolationLevel: "repeatable read", accessMode: "read only" });
    },
  };
}
