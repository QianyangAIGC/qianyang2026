import "server-only";
import { Readable } from "node:stream";
import { AppError } from "@/server/errors";
import { createAssetStorage, type ByteRange } from "@/server/storage/assets";
import { getDownloadable } from "./service";

export async function readAssetPart(request: Request, max: number) {
  if (request.headers.get("content-type") !== "application/octet-stream") {
    throw new AppError("PART_CONTENT_TYPE", 415, "分片须为二进制请求。");
  }
  const reader = request.body?.getReader();
  if (!reader) throw new AppError("EMPTY_PART", 422, "没有分片内容。");
  let received = 0;
  const parts: Buffer[] = [];
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (received > max) {
        await reader.cancel().catch(() => {});
        throw new AppError("PART_TOO_LARGE", 413, "上传分片超过限制。");
      }
      parts.push(Buffer.from(value));
    }
  } finally { reader.releaseLock(); }
  return Buffer.concat(parts, received);
}

function parseRange(value: string, size: number): ByteRange | null {
  const match = /^bytes=(\d{0,12})-(\d{0,12})$/.exec(value);
  if (!match || (!match[1] && !match[2])) return null;
  if (!match[1]) {
    const suffix = Number(match[2]);
    return suffix > 0 ? { start: Math.max(0, size - suffix), end: size - 1 } : null;
  }
  const start = Number(match[1]);
  const end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  return start < size && end >= start ? { start, end } : null;
}

export async function serveAsset(request: Request, id: string, publicOnly: boolean) {
  const asset = await getDownloadable(id, publicOnly);
  const store = await createAssetStorage(asset);
  const size = Number(asset.sizeBytes);
  if (await store.size(asset.objectKey) !== size) throw new AppError("ASSET_OBJECT_MISSING", 404, "素材文件不可用。");
  const value = request.headers.get("range");
  const range = value ? parseRange(value, size) : null;
  const encode = (input: string) => encodeURIComponent(input.toWellFormed()).replace(/['()*]/g, (part) => `%${part.charCodeAt(0).toString(16).toUpperCase()}`);
  const attachment = new URL(request.url).searchParams.get("download") === "1" ||
    asset.kind === "archive" || asset.mimeType.startsWith("application/vnd.");
  const headers = new Headers({
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox; frame-ancestors 'self'",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Content-Type": asset.mimeType,
    "Content-Disposition": `${attachment ? "attachment" : "inline"}; filename*=UTF-8''${encode(asset.fileName)}`,
    "Accept-Ranges": "bytes",
  });
  if (value && !range) {
    headers.set("Content-Range", `bytes */${size}`);
    return new Response(null, { status: 416, headers });
  }
  if (range) headers.set("Content-Range", `bytes ${range.start}-${range.end}/${size}`);
  headers.set("Content-Length", String(range ? range.end - range.start + 1 : size));
  const stream = request.method === "HEAD" ? null : Readable.toWeb(await store.read(asset.objectKey, range ?? undefined)) as ReadableStream<Uint8Array>;
  return new Response(stream, { status: range ? 206 : 200, headers });
}
