import { describe, expect, it } from "vitest";
import { normalizeUsername } from "@/server/auth/login";
import { hashSession, IDLE_SECONDS } from "@/server/auth/session";

describe("auth primitives", () => {
  it("normalizes username only on the server", () =>
    expect(normalizeUsername("  Ｔeacher.A  ")).toBe("teacher.a"));
  it("hashes opaque sessions without retaining the raw value", () => {
    const hash = hashSession("raw-secret", "x".repeat(32));
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(hash).not.toContain("raw-secret");
  });
  it("uses the confirmed eight hour idle duration", () =>
    expect(IDLE_SECONDS).toBe(28800));
  it("rejects an unsafe session pepper", () =>
    expect(() => hashSession("secret", "short")).toThrow(/Session/));
});
