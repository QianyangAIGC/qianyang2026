import "server-only";
import { parseFragment, type DefaultTreeAdapterTypes } from "parse5";
import { asc, desc, eq } from "drizzle-orm";
import { getStudioDatabase } from "@/db/studio/client";
import { auditLogs, mediaEmbeds } from "@/db/studio/schema";
import { AppError } from "@/server/errors";
import { embedInput, embedMode, namedEmbedInput, normalizeEmbedUrl, type SavedEmbed } from "@/features/assets/embed";
import type { StudioActor } from "@/server/studio/contracts";

function isWhitespace(node: DefaultTreeAdapterTypes.ChildNode) {
  return node.nodeName === "#text" && "value" in node && !node.value.trim();
}

export function parseStudioEmbed(value: unknown) {
  const { mode, input } = embedInput.parse(value);
  const invalid = () => new AppError("INVALID_EMBED", 422, "请输入合法的 HTTPS 地址，或粘贴单个 iframe 的分享代码。");
  let candidate = input;
  if (input.startsWith("<")) {
    if (mode !== "iframe") throw invalid();
    let malformed = false;
    const nodes = parseFragment(input, { onParseError: () => { malformed = true; } }).childNodes.filter((node) => !isWhitespace(node));
    const [element] = nodes;
    if (malformed || nodes.length !== 1 || !element || !("tagName" in element) || element.tagName !== "iframe" ||
      element.namespaceURI !== "http://www.w3.org/1999/xhtml" || element.childNodes.some((node) => !isWhitespace(node)) ||
      element.attrs.some((attr) => attr.name === "srcdoc" || attr.name.startsWith("on"))) throw invalid();
    const src = element.attrs.find((attr) => attr.name === "src")?.value;
    if (!src) throw invalid();
    candidate = src.startsWith("//") ? `https:${src}` : src;
  }
  const config = normalizeEmbedUrl(candidate, mode);
  if (!config) throw invalid();
  return config;
}

export async function listEmbeds(): Promise<SavedEmbed[]> {
  const rows = await getStudioDatabase().select().from(mediaEmbeds)
    .orderBy(desc(mediaEmbeds.createdAt), asc(mediaEmbeds.id)).limit(100);
  return rows.flatMap((row) => {
    const mode = embedMode.safeParse(row.mode);
    const config = mode.success ? normalizeEmbedUrl(row.sourceUrl, mode.data) : null;
    return config ? [{ id: row.id, title: row.title, ...config }] : [];
  });
}

export async function saveEmbed(value: unknown, actor: StudioActor) {
  const { title, ...data } = namedEmbedInput.parse(value);
  const config = parseStudioEmbed(data);
  return getStudioDatabase().transaction(async (tx) => {
    const [saved] = await tx.insert(mediaEmbeds).values({ title, mode: config.mode, sourceUrl: config.sourceUrl }).returning({ id: mediaEmbeds.id });
    await tx.insert(auditLogs).values({
      actorId: actor.userId, requestId: actor.requestId, action: "embed.create", entityType: "media_embed", entityId: saved.id,
    });
    return { ...saved, title, ...config };
  });
}

export async function deleteEmbed(id: string, actor: StudioActor) {
  await getStudioDatabase().transaction(async (tx) => {
    const [saved] = await tx.delete(mediaEmbeds).where(eq(mediaEmbeds.id, id)).returning({ id: mediaEmbeds.id });
    if (!saved) throw new AppError("EMBED_NOT_FOUND", 404, "嵌入配置不存在。");
    await tx.insert(auditLogs).values({
      actorId: actor.userId, requestId: actor.requestId, action: "embed.delete", entityType: "media_embed", entityId: saved.id,
    });
  });
}
