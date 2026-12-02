import "server-only";

/** Phase 02 binary I/O contract; signed uploads and CMS policies are added in phase 06. */
export interface StorageAdapter {
  put(id: string, bytes: Uint8Array): Promise<void>;
  get(id: string): Promise<Uint8Array>;
  delete(id: string): Promise<void>;
}
