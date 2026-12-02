import "server-only";
import { randomBytes, randomUUID } from "node:crypto";
import { createStorage } from "@/server/storage/factory";
import { VerificationError } from "@/lib/verification-error";
import { requireIsolatedServices } from "./access";

export async function verifyStorage() {
  requireIsolatedServices();
  const id = randomUUID();
  const bytes = randomBytes(64);
  const storage = createStorage();
  await storage.put(id, bytes);
  try {
    // A fresh adapter must read the persisted bytes; no in-memory object map.
    const received = await createStorage().get(id);
    if (!bytes.equals(received)) throw new VerificationError("STORAGE_ROUNDTRIP_FAILED", 503);
  } finally {
    await storage.delete(id);
  }
  return { status: "passed", write: true, persistedRead: true, cleanup: true } as const;
}
