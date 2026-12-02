import "server-only";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { z } from "zod";
import { VerificationError } from "@/lib/verification-error";
import { verificationLimits } from "@/config/verification";
import type { StorageAdapter } from "./adapter";

/** Standard S3 protocol adapter, NOT a claim that Coze native storage implements S3. */
export class S3StorageAdapter implements StorageAdapter {
  constructor(private readonly client: S3Client, private readonly bucket: string) {}
  private key(id: string) {
    if (!z.uuid().safeParse(id).success) throw new VerificationError("INVALID_OBJECT_ID", 400);
    return `studio-verification/${id}`;
  }
  async put(id: string, bytes: Uint8Array) {
    if (bytes.byteLength > verificationLimits.objectBytes) throw new VerificationError("OBJECT_TOO_LARGE", 413);
    await this.client.send(new PutObjectCommand({ Bucket: this.bucket, Key: this.key(id), Body: bytes, ContentType: "application/octet-stream" }), { abortSignal: AbortSignal.timeout(10000) });
  }
  async get(id: string) {
    const result = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: this.key(id) }), { abortSignal: AbortSignal.timeout(10000) });
    if (!result.Body || (result.ContentLength ?? Infinity) > verificationLimits.objectBytes) {
      throw new VerificationError("INVALID_STORED_OBJECT", 503);
    }
    const bytes = await result.Body.transformToByteArray();
    if (bytes.length > verificationLimits.objectBytes) throw new VerificationError("OBJECT_TOO_LARGE", 413);
    return bytes;
  }
  async delete(id: string) {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: this.key(id) }), { abortSignal: AbortSignal.timeout(10000) });
  }
}
