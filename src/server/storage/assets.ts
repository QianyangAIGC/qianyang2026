import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { lstat, mkdir, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import {
  AbortMultipartUploadCommand, CompleteMultipartUploadCommand, CreateMultipartUploadCommand,
  DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, S3Client, UploadPartCommand,
} from "@aws-sdk/client-s3";
import { AppError } from "@/server/errors";
import { runtimeConfig } from "@/server/platform/runtime";

export type ByteRange = { start: number; end: number };
export type ObjectLocator = { provider: string; bucket: string; objectKey: string };
type Part = { number: number; receipt: string };

export interface AssetStorageAdapter {
  provider: string;
  bucket: string;
  begin(key: string, mime: string): Promise<string>;
  putPart(key: string, session: string, number: number, bytes: Buffer): Promise<string>;
  complete(key: string, session: string, parts: Part[]): Promise<void>;
  size(key: string): Promise<number | null>;
  read(key: string, range?: ByteRange): Promise<Readable>;
  delete(key: string, session?: string | null): Promise<void>;
}

const unavailable = () => new AppError("ASSET_STORAGE_UNAVAILABLE", 503, "对象存储尚未配置或暂不可用。");
export const assetKey = () => `studio-assets/${randomUUID()}`;
function validatedKey(key: string) {
  if (!/^studio-assets\/[a-f0-9-]{36}$/.test(key)) throw unavailable();
  return key;
}
function missing(error: unknown) {
  return error instanceof Error && (
    ("code" in error && error.code === "ENOENT") ||
    ["NotFound", "NoSuchKey"].includes(error.name) ||
    ("$metadata" in error && (error.$metadata as { httpStatusCode?: number }).httpStatusCode === 404)
  );
}

class LocalAssets implements AssetStorageAdapter {
  provider = "local";
  bucket = "studio-assets";
  constructor(private readonly root: string) {}

  private async file(key: string) {
    const base = await realpath(this.root);
    const resolved = await realpath(path.join(base, "studio-assets"));
    const relative = path.relative(base, resolved);
    if (relative !== "studio-assets") throw unavailable();
    return path.join(base, validatedKey(key));
  }

  async begin() { return "local"; }

  async putPart(key: string, _session: string, number: number, bytes: Buffer) {
    const file = await this.file(key);
    const receipt = createHash("sha256").update(bytes).digest("hex");
    const target = `${file}.parts`;
    await mkdir(target, { recursive: true, mode: 0o700 });
    await writeFile(path.join(target, `${number}-${receipt}`), bytes, { mode: 0o600 });
    return receipt;
  }

  async complete(key: string, _session: string, parts: Part[]) {
    const file = await this.file(key);
    if (await this.size(key) !== null) {
      await rm(`${file}.parts`, { recursive: true, force: true });
      return;
    }
    const temporary = `${file}-${randomUUID()}.tmp`;
    try {
      const input = Readable.from((async function* () {
        for (const part of parts) {
          if (!/^[a-f0-9]{64}$/.test(part.receipt)) throw unavailable();
          yield* createReadStream(path.join(`${file}.parts`, `${part.number}-${part.receipt}`));
        }
      })());
      await pipeline(input, createWriteStream(temporary, { flags: "wx", mode: 0o600 }));
      await rename(temporary, file);
      await rm(`${file}.parts`, { recursive: true, force: true });
    } finally { await rm(temporary, { force: true }); }
  }

  async size(key: string) {
    try {
      const entry = await lstat(await this.file(key));
      return entry.isFile() ? entry.size : null;
    }
    catch (error) { if (missing(error)) return null; throw error; }
  }

  async read(key: string, range?: ByteRange) {
    const file = await this.file(key);
    if (!(await lstat(file)).isFile()) throw unavailable();
    return createReadStream(file, range);
  }

  async delete(key: string) {
    const file = await this.file(key);
    await rm(file, { force: true });
    await rm(`${file}.parts`, { recursive: true, force: true });
  }
}

class S3Assets implements AssetStorageAdapter {
  constructor(readonly provider: string, readonly bucket: string, private readonly client: S3Client) {}
  private target(key: string) { return { Bucket: this.bucket, Key: validatedKey(key) }; }
  async begin(key: string, mime: string) {
    const result = await this.client.send(new CreateMultipartUploadCommand({ ...this.target(key), ContentType: mime }), { abortSignal: AbortSignal.timeout(15_000) });
    if (!result.UploadId) throw unavailable();
    return result.UploadId;
  }
  async putPart(key: string, session: string, number: number, bytes: Buffer) {
    const result = await this.client.send(new UploadPartCommand({
      ...this.target(key), UploadId: session, PartNumber: number, Body: bytes, ContentLength: bytes.length,
    }), { abortSignal: AbortSignal.timeout(60_000) });
    if (!result.ETag) throw unavailable();
    return result.ETag;
  }
  async complete(key: string, session: string, parts: Part[]) {
    if (await this.size(key) !== null) return;
    await this.client.send(new CompleteMultipartUploadCommand({
      ...this.target(key), UploadId: session, MultipartUpload: {
        Parts: parts.map(({ number, receipt }) => ({ PartNumber: number, ETag: receipt })),
      },
    }), { abortSignal: AbortSignal.timeout(60_000) });
  }
  async size(key: string) {
    try {
      const result = await this.client.send(new HeadObjectCommand(this.target(key)), { abortSignal: AbortSignal.timeout(15_000) });
      return result.ContentLength ?? null;
    } catch (error) { if (missing(error)) return null; throw error; }
  }
  async read(key: string, range?: ByteRange) {
    const result = await this.client.send(new GetObjectCommand({
      ...this.target(key), ...(range ? { Range: `bytes=${range.start}-${range.end}` } : {}),
    }), { abortSignal: AbortSignal.timeout(180_000) });
    if (!(result.Body instanceof Readable)) throw unavailable();
    return result.Body;
  }
  async delete(key: string, session?: string | null) {
    const target = this.target(key);
    if (session) {
      try {
        await this.client.send(new AbortMultipartUploadCommand({ ...target, UploadId: session }), { abortSignal: AbortSignal.timeout(15_000) });
      } catch (error) {
        if (!missing(error) && !(error instanceof Error && error.name === "NoSuchUpload")) throw error;
      }
    }
    await this.client.send(new DeleteObjectCommand(target), { abortSignal: AbortSignal.timeout(15_000) });
  }
}

let cachedRemote: AssetStorageAdapter | undefined;

export async function createAssetStorage(locator?: Pick<ObjectLocator, "bucket" | "provider">): Promise<AssetStorageAdapter> {
  const runtime = runtimeConfig();
  const env = process.env;
  const local = ["local", "test"].includes(runtime.environment) && runtime.platform !== "coze";
  const provider = env.STUDIO_ASSET_STORAGE_PROVIDER || (runtime.platform === "coze" ? "coze" : env.STUDIO_STORAGE_PROVIDER || "local");
  let adapter: AssetStorageAdapter;
  if (provider === "local") {
    if (!local) throw unavailable();
    // Runtime-only data lives outside the files traced for deployment.
    const configured = path.resolve(/* turbopackIgnore: true */ env.STUDIO_ASSET_LOCAL_DIR || ".local/assets");
    const relative = path.relative(path.resolve(".local"), configured);
    if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
      throw new AppError("ASSET_LOCAL_PATH", 503, "开发素材目录必须位于 .local 内。");
    }
    await mkdir(path.join(configured, "studio-assets"), { recursive: true, mode: 0o700 });
    const privateRoot = await realpath(/* turbopackIgnore: true */ configured);
    const workspace = await realpath(process.cwd());
    const canonicalRelative = path.relative(path.join(workspace, ".local"), privateRoot);
    if (!canonicalRelative || canonicalRelative.startsWith("..") || path.isAbsolute(canonicalRelative)) throw unavailable();
    adapter = new LocalAssets(privateRoot);
  } else if (provider === "s3" || provider === "coze") {
    const coze = provider === "coze";
    const bucket = coze ? env.COZE_BUCKET_NAME : env.STUDIO_STORAGE_BUCKET;
    const endpoint = coze ? env.COZE_BUCKET_ENDPOINT_URL : env.STUDIO_STORAGE_ENDPOINT;
    const region = env.STUDIO_STORAGE_REGION || (coze ? "cn-beijing" : undefined);
    const key = env.STUDIO_STORAGE_ACCESS_KEY;
    const secret = env.STUDIO_STORAGE_SECRET_KEY;
    if (!bucket || !region || (coze && (!endpoint || !(env.STUDIO_COZE_STORAGE_TOKEN_FILE || env.STUDIO_COZE_STORAGE_TOKEN))) ||
        (!coze && (!key || !secret))) throw unavailable();
    if (endpoint) {
      const url = new URL(endpoint);
      if (url.username || url.password || url.search || url.hash || !(url.protocol === "https:" || (local && url.protocol === "http:"))) throw unavailable();
    }
    if (!cachedRemote) {
      const client = new S3Client({
        region, endpoint, forcePathStyle: coze || env.STUDIO_STORAGE_FORCE_PATH_STYLE === "true",
        requestChecksumCalculation: "WHEN_REQUIRED", responseChecksumValidation: "WHEN_REQUIRED",
        credentials: { accessKeyId: coze ? "workload-identity" : key!, secretAccessKey: coze ? "placeholder" : secret! },
        maxAttempts: 2,
      });
      if (coze) client.middlewareStack.add((next) => async (args) => {
        const request = args.request as { headers: Record<string, string> };
        const token = env.STUDIO_COZE_STORAGE_TOKEN_FILE
          ? (await readFile(/* turbopackIgnore: true */ env.STUDIO_COZE_STORAGE_TOKEN_FILE, "utf8")).trim()
          : env.STUDIO_COZE_STORAGE_TOKEN?.trim();
        if (!token || /[\r\n]/.test(token)) throw unavailable();
        delete request.headers.authorization;
        delete request.headers["x-amz-date"];
        request.headers["x-storage-token"] = token;
        return next(args);
      }, { step: "deserialize", priority: "high", name: "cozeWorkloadStorageIdentity" });
      cachedRemote = new S3Assets(provider, bucket, client);
    }
    adapter = cachedRemote;
  } else throw unavailable();
  if (locator && (locator.provider !== adapter.provider || locator.bucket !== adapter.bucket)) throw unavailable();
  return adapter;
}
