import "server-only";
import { fromBuffer, type Entry } from "yauzl";
import { AppError } from "@/server/errors";
import { getAssetFormat } from "@/features/assets/contracts";
import type { AssetStorageAdapter } from "@/server/storage/assets";

export const invalidAsset = () => new AppError("UNSUPPORTED_ASSET_CONTENT", 422, "文件真实内容与格式不匹配，或包含不受支持的外部资源。");

async function readBytes(store: AssetStorageAdapter, key: string, start: number, end: number) {
  const stream = await store.read(key, { start, end });
  const expected = end - start + 1;
  const chunks: Buffer[] = [];
  let count = 0;
  for await (const chunk of stream) {
    const part = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    count += part.length;
    if (count > expected) throw invalidAsset();
    chunks.push(part);
  }
  if (count !== expected) throw invalidAsset();
  return Buffer.concat(chunks, count);
}

function docxStructure(bytes: Buffer) {
  return new Promise<boolean>((resolve) => {
    fromBuffer(bytes, { lazyEntries: true, validateEntrySizes: true }, (error, zip) => {
      if (error || !zip) { resolve(false); return; }
      const names = new Set<string>();
      let expandedSize = 0;
      zip.on("error", () => { zip.close(); resolve(false); });
      zip.on("entry", (entry: Entry) => {
        expandedSize += entry.uncompressedSize;
        if (zip.entryCount > 4000 || expandedSize > 150 * 1024 * 1024 || entry.isEncrypted() ||
          /(?:^|\/)vbaProject\.bin$/i.test(entry.fileName) || names.has(entry.fileName)) {
          zip.close();
          resolve(false);
          return;
        }
        names.add(entry.fileName);
        zip.readEntry();
      });
      zip.on("end", () => resolve(names.has("[Content_Types].xml") && names.has("word/document.xml")));
      zip.readEntry();
    });
  });
}

function gltfStructure(bytes: Buffer) {
  let value: unknown;
  try { value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); }
  catch { return false; }
  if (!value || typeof value !== "object" || !("asset" in value) || !value.asset ||
      typeof value.asset !== "object" || !("version" in value.asset) || value.asset.version !== "2.0") return false;
  const stack: unknown[] = [value];
  while (stack.length) {
    const item = stack.pop();
    if (!item || typeof item !== "object") continue;
    for (const [key, child] of Object.entries(item)) {
      if (key === "uri" && (typeof child !== "string" ||
          !/^data:(?:application\/(?:octet-stream|gltf-buffer)|image\/(?:png|jpeg|webp|ktx2));base64,[A-Za-z0-9+/=]+$/.test(child))) return false;
      if (child && typeof child === "object") stack.push(child);
    }
  }
  return true;
}

export async function validateStoredAsset(store: AssetStorageAdapter, key: string, fileName: string, size: number) {
  const format = getAssetFormat(fileName);
  if (!format || size < 1 || size > format.maximum || await store.size(key) !== size) throw invalidAsset();
  const bytes = await readBytes(store, key, 0, Math.min(size, 4096) - 1);
  const text = (start: number, end: number) => bytes.toString("latin1", start, end);
  const prefix = (hex: string) => bytes.subarray(0, hex.length / 2).toString("hex") === hex;

  let valid: boolean;
  switch (format.ext) {
    case "jpg": case "jpeg": valid = size > 4 && prefix("ffd8ff"); break;
    case "png": valid = size >= 33 && prefix("89504e470d0a1a0a") && text(12, 16) === "IHDR"; break;
    case "webp": valid = size >= 16 && text(0, 4) === "RIFF" && text(8, 12) === "WEBP" && bytes.readUInt32LE(4) + 8 === size; break;
    case "avif": valid = size >= 16 && text(4, 8) === "ftyp" && /avif|avis/.test(text(8, Math.min(bytes.length, bytes.readUInt32BE(0)))); break;
    case "mp4": valid = size >= 16 && text(4, 8) === "ftyp" && /^(?:iso[2-9m]|mp4[12]|avc1|M4V |MSNV|dash|cmf[cv])/.test(text(8, 12)); break;
    case "webm": valid = prefix("1a45dfa3") && text(4, 256).includes("webm"); break;
    case "wav": valid = size >= 44 && text(0, 4) === "RIFF" && text(8, 12) === "WAVE" && bytes.readUInt32LE(4) + 8 === size; break;
    case "mp3": valid = size > 10 && (text(0, 3) === "ID3" || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)); break;
    case "pdf": valid = /^%PDF-[12]\.\d/.test(text(0, 12)) && (await readBytes(store, key, Math.max(0, size - 2048), size - 1)).includes(Buffer.from("%%EOF")); break;
    case "docx": valid = prefix("504b0304") && await docxStructure(await readBytes(store, key, 0, size - 1)); break;
    case "zip": {
      const tail = await readBytes(store, key, Math.max(0, size - 65_557), size - 1);
      valid = size >= 22 && (prefix("504b0304") || prefix("504b0506")) && tail.includes(Buffer.from("504b0506", "hex"));
      break;
    }
    case "blend": valid = size > 12 && /^BLENDER[-_][vV][0-9]{3}/.test(text(0, 12)); break;
    case "fbx": valid = size > 27 && (text(0, 23) === "Kaydara FBX Binary  \0\x1a\0" || /^\s*;\s*FBX\s+[\d.]+/m.test(text(0, 256))); break;
    case "obj": valid = size > 12 && !bytes.includes(0) && /^\s*v\s+[+-]?(?:\d|\.\d)/m.test(text(0, bytes.length)); break;
    case "uasset": case "umap": valid = size >= 16 && (prefix("c1832a9e") || prefix("9e2a83c1")); break;
    case "txt": case "md": case "markdown": {
      const document = await readBytes(store, key, 0, size - 1);
      try { new TextDecoder("utf-8", { fatal: true }).decode(document); valid = !document.includes(0); }
      catch { valid = false; }
      break;
    }
    case "gltf": valid = gltfStructure(await readBytes(store, key, 0, size - 1)); break;
    case "glb": {
      const header = size >= 20 && text(0, 4) === "glTF" && bytes.readUInt32LE(4) === 2 && bytes.readUInt32LE(8) === size && text(16, 20) === "JSON";
      const jsonLength = header ? bytes.readUInt32LE(12) : 0;
      valid = jsonLength > 0 && jsonLength % 4 === 0 && jsonLength <= 16 * 1024 * 1024 && jsonLength + 20 <= size &&
        gltfStructure(await readBytes(store, key, 20, 19 + jsonLength));
      break;
    }
  }
  if (!valid) throw invalidAsset();
}
