import { z } from "zod";

export const embedMode = z.enum(["iframe", "video", "link"]);
export type EmbedMode = z.infer<typeof embedMode>;
export type EmbedConfig = { mode: EmbedMode; provider: string; sourceUrl: string; externalUrl: string };
export type SavedEmbed = EmbedConfig & { id: string; title: string };
export const embedInput = z.strictObject({ mode: embedMode, input: z.string().trim().min(1).max(8000) });
export const namedEmbedInput = embedInput.extend({ title: z.string().trim().min(1).max(160) });

function externalHttps(input: string) {
  if (input.startsWith("//") || /[\s\\]/.test(input) || Array.from(input).some((c) => c.charCodeAt(0) < 32)) return null;
  try {
    const url = new URL(input);
    if (url.protocol !== "https:" || url.username || url.password || url.port ||
      !/^[a-z0-9-]+(?:[.][a-z0-9-]+)*[.][a-z]{2,}$/i.test(url.hostname) ||
      /[.](?:local|internal|localhost|test|invalid)$/i.test(url.hostname)) return null;
    return url;
  } catch { return null; }
}

const match = (path: string, pattern: RegExp) => pattern.exec(path)?.[1];

const numberParameter = (value: string | null, maximum: number) =>
  value && /^\d{1,8}$/.test(value) && Number(value) <= maximum ? String(Number(value)) : null;

function fallback(url: URL) {
  return { mode: "link" as const, provider: "外部链接", sourceUrl: url.origin + url.pathname, externalUrl: url.origin + url.pathname };
}

export function normalizeEmbedUrl(input: string, mode: EmbedMode): EmbedConfig | null {
  const url = externalHttps(input.trim());
  if (!url) return null;
  const host = url.hostname;
  if (mode === "link") {
    const player = normalizeEmbedUrl(url.href, "iframe");
    if (player?.mode !== "iframe") return fallback(url);
    return { mode: "link", provider: "外部链接", sourceUrl: player.externalUrl, externalUrl: player.externalUrl };
  }
  if (mode === "video") {
    if (!/[.](?:mp4|webm)$/i.test(url.pathname)) return fallback(url);
    return { ...fallback(url), mode: "video", provider: "独立视频" };
  }

  if (["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be", "www.youtube-nocookie.com", "youtube-nocookie.com"].includes(host)) {
    const id = host === "youtu.be" ? match(url.pathname, /^\/([\w-]{11})\/?$/)
      : url.pathname === "/watch" ? url.searchParams.get("v")
        : match(url.pathname, /^\/(?:embed|shorts)\/([\w-]{11})\/?$/);
    if (!id || !/^[\w-]{11}$/.test(id)) return fallback(url);
    const source = new URL(`https://www.youtube-nocookie.com/embed/${id}`);
    const start = numberParameter(url.searchParams.get("start"), 86_400);
    if (start) source.searchParams.set("start", start);
    return { mode: "iframe", provider: "YouTube", sourceUrl: source.href, externalUrl: `https://www.youtube.com/watch?v=${id}` };
  }

  if (["bilibili.com", "www.bilibili.com", "player.bilibili.com"].includes(host)) {
    const isPlayer = host === "player.bilibili.com" && url.pathname === "/player.html";
    const id = isPlayer ? url.searchParams.get("bvid") : match(url.pathname, /^\/video\/(BV[a-zA-Z0-9]{10})\/?$/);
    const aid = isPlayer ? numberParameter(url.searchParams.get("aid"), 99_999_999) : match(url.pathname, /^\/video\/av(\d{1,12})\/?$/);
    const bv = id && /^BV[a-zA-Z0-9]{10}$/.test(id) ? id : null;
    if (!bv && !aid) return fallback(url);
    const source = new URL("https://player.bilibili.com/player.html");
    if (bv) source.searchParams.set("bvid", bv);
    else if (aid) source.searchParams.set("aid", aid);
    const page = numberParameter(url.searchParams.get("page") ?? url.searchParams.get("p"), 10_000);
    if (page && page !== "0") source.searchParams.set("page", page);
    source.searchParams.set("autoplay", "0");
    return { mode: "iframe", provider: "哔哩哔哩", sourceUrl: source.href, externalUrl: `https://www.bilibili.com/video/${bv ?? "av" + aid}` };
  }

  if (["sketchfab.com", "www.sketchfab.com"].includes(host)) {
    const id = match(url.pathname, /^\/(?:models\/([0-9a-f]{32})(?:\/embed)?|3d-models\/[\w-]+)\/?$/i) ??
      match(url.pathname, /^\/3d-models\/[\w-]+-([0-9a-f]{32})\/?$/i);
    if (!id) return fallback(url);
    return { mode: "iframe", provider: "Sketchfab", sourceUrl: `https://sketchfab.com/models/${id}/embed?autostart=0`, externalUrl: `https://sketchfab.com/models/${id}` };
  }

  if (["vimeo.com", "www.vimeo.com", "player.vimeo.com"].includes(host)) {
    const id = match(url.pathname, /^\/(?:video\/)?(\d{5,15})\/?$/);
    if (!id) return fallback(url);
    return { mode: "iframe", provider: "Vimeo", sourceUrl: `https://player.vimeo.com/video/${id}?dnt=1`, externalUrl: `https://vimeo.com/${id}` };
  }
  return fallback(url);
}
