import "server-only";
import path from "node:path";
import { z } from "zod";
import { S3Client } from "@aws-sdk/client-s3";
import { runtimeConfig, type RuntimeEnvironment } from "@/server/platform/runtime";
import { VerificationError } from "@/lib/verification-error";
import { LocalFileStorageAdapter } from "./local";
import { S3StorageAdapter } from "./s3";
import type { StorageAdapter } from "./adapter";

export function createStorage(env: RuntimeEnvironment = process.env): StorageAdapter {
  const runtime = runtimeConfig(env);
  if (env.STUDIO_STORAGE_PROVIDER === "local") {
    if (!["local", "test"].includes(runtime.environment) || runtime.platform === "coze") {
      throw new VerificationError("PERSISTENT_STORAGE_REQUIRED", 503);
    }
    const root = env.STUDIO_LOCAL_STORAGE_DIR;
    if (!root) throw new VerificationError("STORAGE_NOT_CONFIGURED", 503);
    return new LocalFileStorageAdapter(path.resolve(root));
  }
  if (env.STUDIO_STORAGE_PROVIDER !== "s3") throw new VerificationError("STORAGE_ADAPTER_NOT_CONFIGURED", 503);
  const parsed = z.object({
    STUDIO_STORAGE_ENDPOINT: z.url().optional(),
    STUDIO_STORAGE_REGION: z.string().min(1),
    STUDIO_STORAGE_BUCKET: z.string().min(3),
    STUDIO_STORAGE_ACCESS_KEY: z.string().min(1),
    STUDIO_STORAGE_SECRET_KEY: z.string().min(1),
    STUDIO_STORAGE_FORCE_PATH_STYLE: z.enum(["true", "false"]).default("false"),
  }).safeParse({ ...env, STUDIO_STORAGE_ENDPOINT: env.STUDIO_STORAGE_ENDPOINT || undefined });
  if (!parsed.success) throw new VerificationError("STORAGE_NOT_CONFIGURED", 503);
  const data = parsed.data;
  if (data.STUDIO_STORAGE_ENDPOINT && !["local", "test"].includes(runtime.environment) && new URL(data.STUDIO_STORAGE_ENDPOINT).protocol !== "https:") {
    throw new VerificationError("STORAGE_TLS_REQUIRED", 503);
  }
  return new S3StorageAdapter(new S3Client({
    endpoint: data.STUDIO_STORAGE_ENDPOINT,
    region: data.STUDIO_STORAGE_REGION,
    credentials: { accessKeyId: data.STUDIO_STORAGE_ACCESS_KEY, secretAccessKey: data.STUDIO_STORAGE_SECRET_KEY },
    forcePathStyle: data.STUDIO_STORAGE_FORCE_PATH_STYLE === "true",
    maxAttempts: 2,
  }), data.STUDIO_STORAGE_BUCKET);
}
