import "server-only";
import { constants } from "node:fs";
import { lstat, mkdir, open, realpath, unlink } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { VerificationError } from "@/lib/verification-error";
import { verificationLimits } from "@/config/verification";
import type { StorageAdapter } from "./adapter";

export class LocalFileStorageAdapter implements StorageAdapter {
  constructor(private readonly root: string) {}

  private async file(id: string) {
    if (!z.uuid().safeParse(id).success) throw new VerificationError("INVALID_OBJECT_ID", 400);
    await mkdir(this.root, { recursive: true, mode: 0o700 });
    const base = await realpath(this.root);
    const file = path.join(base, id);
    try {
      const stat = await lstat(file);
      if (stat.isSymbolicLink() || !stat.isFile()) throw new VerificationError("UNSAFE_OBJECT_PATH", 400);
    } catch (error) {
      if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
    }
    return file;
  }

  async put(id: string, bytes: Uint8Array) {
    if (bytes.byteLength > verificationLimits.objectBytes) throw new VerificationError("OBJECT_TOO_LARGE", 413);
    const file = await open(await this.file(id), "wx", 0o600);
    try { await file.writeFile(bytes); } finally { await file.close(); }
  }

  async get(id: string) {
    const file = await open(await this.file(id), constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    try {
      if ((await file.stat()).size > verificationLimits.objectBytes) throw new VerificationError("OBJECT_TOO_LARGE", 413);
      return new Uint8Array(await file.readFile());
    } finally { await file.close(); }
  }

  async delete(id: string) { await unlink(await this.file(id)); }
}
