import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, rm, writeFile, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { requireVerificationAccess } from "../src/server/verification/access";
import { databaseOptions } from "../src/db/postgres";
import { createStorage } from "../src/server/storage/factory";
import { LocalFileStorageAdapter } from "../src/server/storage/local";
import { verificationFailure } from "../src/server/verification/response";
import { createVerificationStream } from "../src/server/verification/sse";
import { GET as environmentProbe } from "../src/app/api/verification/environment/route";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const token = "synthetic-test-only-token-".repeat(2);
const enabled = { STUDIO_APP_ENV: "test", STUDIO_ENABLE_PROBES: "true", STUDIO_PROBE_TOKEN: token };
const request = () => new Request("http://localhost/api/verification/environment", { headers: { Authorization: `Bearer ${token}` } });
afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });

describe("Studio probe boundaries", () => {
  it("is closed by default, rejects anonymous calls, and never enables in production", () => {
    expect(() => requireVerificationAccess(request(), {})).toThrow("NOT_FOUND");
    expect(() => requireVerificationAccess(new Request("http://localhost"), enabled)).toThrow("UNAUTHORIZED");
    expect(() => requireVerificationAccess(request(), { ...enabled, STUDIO_APP_ENV: "production" })).toThrow("NOT_FOUND");
    expect(requireVerificationAccess(request(), enabled).environment).toBe("test");
  });
  it("rejects short configuration tokens and wrong bearer values", () => {
    expect(() => requireVerificationAccess(request(), { ...enabled, STUDIO_PROBE_TOKEN: "short" })).toThrow("PROBE_NOT_CONFIGURED");
    expect(() => requireVerificationAccess(request(), { ...enabled, STUDIO_PROBE_TOKEN: "other".repeat(10) })).toThrow("UNAUTHORIZED");
  });
  it("does not disclose configuration values or infrastructure exceptions", async () => {
    const response = verificationFailure(new Error("postgres://sensitive-value /private/path secret"));
    expect(response.status).toBe(503);
    const text = await response.text();
    expect(text).not.toMatch(/sensitive-value|private\/path|secret/);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
  it("reports a missing server marker as failure, then reads presence without disclosing it", async () => {
    Object.entries(enabled).forEach(([key,value]) => vi.stubEnv(key,value));
    vi.stubEnv("STUDIO_ENV_SENTINEL", "");
    expect(environmentProbe(request()).status).toBe(503);
    vi.stubEnv("STUDIO_ENV_SENTINEL", "private-marker-must-not-leak");
    const response = environmentProbe(request());
    expect(response.status).toBe(200);
    expect(await response.text()).not.toContain("private-marker-must-not-leak");
  });
  it("requires real DB configuration and verified TLS outside local/test", () => {
    expect(() => databaseOptions({})).toThrow("DATABASE_NOT_CONFIGURED");
    const config = { STUDIO_DATABASE_URL: "postgres://user:example@localhost/test", STUDIO_APP_ENV: "test", STUDIO_DATABASE_SSL: "disable" };
    expect(databaseOptions(config).ssl).toBe(false);
    expect(() => databaseOptions({ ...config, STUDIO_APP_ENV: "staging" })).toThrow("DATABASE_TLS_REQUIRED");
    expect(() => databaseOptions({ ...config, STUDIO_DATABASE_URL: `${config.STUDIO_DATABASE_URL}?sslmode=no-verify` })).toThrow("DATABASE_SSL_OPTIONS_CONFLICT");
    expect(databaseOptions({ ...config, STUDIO_APP_ENV: "staging", STUDIO_DATABASE_SSL: "verify-full" }).ssl).toEqual({ rejectUnauthorized: true });
  });
  it("rejects local disks on Coze and deployed production, with no silent fallback", () => {
    expect(() => createStorage({ STUDIO_APP_ENV: "production", STUDIO_STORAGE_PROVIDER: "local" })).toThrow("PERSISTENT_STORAGE_REQUIRED");
    expect(() => createStorage({ STUDIO_APP_ENV: "local", STUDIO_PLATFORM: "coze", STUDIO_STORAGE_PROVIDER: "local" })).toThrow("PERSISTENT_STORAGE_REQUIRED");
    expect(() => createStorage({ STUDIO_APP_ENV: "test", STUDIO_STORAGE_PROVIDER: "coze-native" })).toThrow("STORAGE_ADAPTER_NOT_CONFIGURED");
  });
});

describe("Actual local file persistence", () => {
  it("survives a new adapter and enforces object IDs, sizes, collision and cleanup", async () => {
    const root = await mkdtemp(path.join(tmpdir(),"studio-storage-"));
    try {
      const first = new LocalFileStorageAdapter(root);
      const second = new LocalFileStorageAdapter(root);
      const id = randomUUID();
      const bytes = new Uint8Array([0,12,34,255]);
      await first.put(id,bytes);
      expect(await second.get(id)).toEqual(bytes);
      await expect(second.put(id,bytes)).rejects.toThrow();
      await expect(first.get("../escape")).rejects.toThrow("INVALID_OBJECT_ID");
      await expect(first.put(randomUUID(), new Uint8Array(1025))).rejects.toThrow("OBJECT_TOO_LARGE");
      await second.delete(id);
      await expect(first.get(id)).rejects.toThrow();
    } finally { await rm(root,{recursive:true,force:true}); }
  });
  it.skipIf(process.platform === "win32")("rejects symlink objects", async () => {
    const root = await mkdtemp(path.join(tmpdir(),"studio-symlink-"));
    try {
      const id=randomUUID();
      await writeFile(path.join(root,"target"),"test");
      await symlink(path.join(root,"target"),path.join(root,id));
      await expect(new LocalFileStorageAdapter(root).get(id)).rejects.toThrow("UNSAFE_OBJECT_PATH");
    } finally { await rm(root,{recursive:true,force:true}); }
  });
});

describe("SSE lifecycle", () => {
  it("delivers an initial frame before timed frames, closes and releases timers", async () => {
    vi.useFakeTimers();
    const stream = createVerificationStream(new AbortController().signal,2);
    const reader = stream.getReader();
    expect(new TextDecoder().decode((await reader.read()).value)).toContain("event: start");
    await vi.advanceTimersByTimeAsync(2000);
    const text = new TextDecoder();
    let result="";
    while(true) { const chunk=await reader.read(); if(chunk.done) break; result+=text.decode(chunk.value); }
    expect(result.match(/event: tick/g)).toHaveLength(2);
    expect(result).toContain("event: done");
    expect(vi.getTimerCount()).toBe(0);
  });
  it("releases timers on both request abort and reader cancellation", async () => {
    vi.useFakeTimers();
    const abort=new AbortController();
    const reader=createVerificationStream(abort.signal,120).getReader();
    await reader.read(); abort.abort();
    expect((await reader.read()).done).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    const cancelled=createVerificationStream(new AbortController().signal,120).getReader();
    await cancelled.cancel();
    expect(vi.getTimerCount()).toBe(0);
  });
});

it("parses the original GLB with the actual Three GLTFLoader", async () => {
  const bytes=readFileSync("public/models/verification.glb");
  const gltf=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength), "");
  expect(gltf.scene.children[0].name).toBe("VerificationOctahedron");
  expect(gltf.scene.children[0].type).toBe("Mesh");
});
