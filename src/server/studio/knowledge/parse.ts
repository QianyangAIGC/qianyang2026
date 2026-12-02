import "server-only";
import { SaxesParser } from "saxes";
import { fromBuffer } from "yauzl";
import { AppError } from "@/server/errors";

const maximumText = 240_000;
export type TextChunk = { ordinal: number; page: number | null; excerpt: string; terms: string };
type PageText = { page: number | null; text: string };
const invalid = () => new AppError("KNOWLEDGE_PARSE_FAILED", 422, "文档无法解析，或没有可索引的文字。");

const decode = (source: Uint8Array) => new TextDecoder("utf-8", { fatal: true }).decode(source);

function documentXml(bytes: Buffer): Promise<string> {
  return new Promise((resolve, reject) => {
    fromBuffer(bytes, { lazyEntries: true, validateEntrySizes: true }, (error, zip) => {
      if (error || !zip || zip.entryCount > 3000) { zip?.close(); reject(invalid()); return; }
      const fail = () => { zip.close(); reject(invalid()); };
      zip.once("error", fail);
      zip.once("end", fail);
      zip.on("entry", (entry) => {
        if (entry.fileName !== "word/document.xml") { zip.readEntry(); return; }
        if (entry.uncompressedSize > 4 * 1024 * 1024 || (entry.generalPurposeBitFlag & 1)) { fail(); return; }
        zip.openReadStream(entry, (error, stream) => {
          if (error || !stream) { fail(); return; }
          const parts: Buffer[] = [];
          let size = 0;
          stream.on("data", (chunk: Buffer) => {
            size += chunk.length;
            if (size > 4 * 1024 * 1024) { stream.destroy(); fail(); return; }
            parts.push(chunk);
          });
          stream.once("error", fail);
          stream.once("end", () => {
            zip.close();
            try { resolve(decode(Buffer.concat(parts))); } catch { reject(invalid()); }
          });
        });
      });
      zip.readEntry();
    });
  });
}

async function readWord(bytes: Buffer) {
  const xml = await documentXml(bytes);
  const namespace = new Set(["http://schemas.openxmlformats.org/wordprocessingml/2006/main", "http://purl.oclc.org/ooxml/wordprocessingml/main"]);
  const parser = new SaxesParser({ xmlns: true });
  let output = "", textDepth = 0, deleted = 0;
  parser.on("doctype", () => { throw invalid(); });
  parser.on("error", () => { throw invalid(); });
  parser.on("opentag", (tag) => {
    if (!namespace.has(tag.uri)) return;
    if (tag.local === "del" || tag.local === "moveFrom") deleted++;
    if (tag.local === "t") textDepth++;
    if (!deleted && (tag.local === "br" || tag.local === "tab")) output += " ";
  });
  parser.on("text", (value) => {
    if (textDepth && !deleted && output.length <= maximumText) output += value;
  });
  parser.on("closetag", (tag) => {
    if (!namespace.has(tag.uri)) return;
    if (tag.local === "t") textDepth--;
    if (tag.local === "del" || tag.local === "moveFrom") deleted--;
    if (tag.local === "p") output += "\n";
  });
  parser.write(xml).close();
  return output;
}

async function readPdf(bytes: Buffer, signal: AbortSignal): Promise<PageText[]> {
  const { getResolvedPDFJS } = await import("unpdf");
  const { getDocument } = await getResolvedPDFJS();
  const task = getDocument({
    data: Uint8Array.from(bytes), useWorkerFetch: false, useSystemFonts: false,
    disableFontFace: true, enableXfa: false,
  });
  let disposed: Promise<void> | undefined;
  const destroy = () => disposed ??= task.destroy();
  const abort = () => { void destroy().catch(() => undefined); };
  signal.addEventListener("abort", abort, { once: true });
  try {
    signal.throwIfAborted();
    const pdf = await task.promise;
    if (pdf.numPages > 120) throw new AppError("KNOWLEDGE_PDF_LIMIT", 422, "PDF 超过 120 页，请拆分后重新上传。");
    const pages: PageText[] = [];
    let total = 0;
    for (let number = 1; number <= pdf.numPages; number++) {
      signal.throwIfAborted();
      const page = await pdf.getPage(number);
      const content = await page.getTextContent();
      const text = content.items.map((item) => "str" in item ? item.str + (item.hasEOL ? "\n" : " ") : "").join("");
      pages.push({ page: number, text });
      total += text.length;
      if (total > maximumText) throw new AppError("KNOWLEDGE_TEXT_LIMIT", 422, "提取文字过多，请拆分文档。");
    }
    return pages;
  } finally {
    signal.removeEventListener("abort", abort);
    await destroy();
  }
}

export function searchTerms(value: string) {
  const separated = value.normalize("NFKC").toLowerCase().replace(/(\p{Script=Han}+)/gu, " $1 ");
  const terms = new Set<string>();
  for (const entry of separated.matchAll(/[\p{L}\p{N}]{1,64}/gu)) {
    const token = entry[0];
    if (/^\p{Script=Han}+$/u.test(token)) {
      if (token.length === 1) terms.add(token);
      for (let i = 0; i + 1 < token.length; i++) terms.add(token.slice(i, i + 2));
    } else if (token.length >= 2) terms.add(token);
  }
  return [...terms];
}

export async function parseKnowledgeFile(mime: string, file: Buffer, signal: AbortSignal) {
  signal.throwIfAborted();
  const pages = mime === "application/pdf" ? await readPdf(file, signal)
    : [{ page: null, text: mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ? await readWord(file) : decode(file) }];
  if (pages.reduce((sum, item) => sum + item.text.length, 0) > maximumText) {
    throw new AppError("KNOWLEDGE_TEXT_LIMIT", 422, "提取文字过多，请拆分文档。");
  }
  const chunks: TextChunk[] = [];
  for (const { page, text } of pages) {
    signal.throwIfAborted();
    const clean = text.replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, " ").trim();
    for (let offset = 0; offset < clean.length;) {
      const candidate = clean.slice(offset, offset + 950);
      const end = candidate.length < 950 ? candidate.length : Math.max(700, candidate.lastIndexOf("\n") + 1, candidate.lastIndexOf("。") + 1);
      const excerpt = candidate.slice(0, end).trim();
      const terms = searchTerms(excerpt).join(" ");
      if (terms) chunks.push({ page, ordinal: chunks.length, excerpt, terms });
      if (offset + end >= clean.length) break;
      offset += end - 90;
    }
  }
  if (!chunks.length) throw invalid();
  return chunks;
}
