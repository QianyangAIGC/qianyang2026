import { describe, expect, it } from "vitest";
import { assertClassAccess, trustedOwnerId } from "@/server/authorization";

describe("authorization", () => {
  const staff = [
    { teacher_user_id: "lead", staff_role: "lead_teacher" as const },
    { teacher_user_id: "assistant", staff_role: "assistant" as const },
  ];
  it("allows the lead teacher", () =>
    expect(() => assertClassAccess("lead", "teacher", staff)).not.toThrow());
  it("allows an assigned assistant", () =>
    expect(() =>
      assertClassAccess("assistant", "teacher", staff),
    ).not.toThrow());
  it("denies an unrelated teacher even with a guessed class id", () =>
    expect(() => assertClassAccess("attacker", "teacher", staff)).toThrowError(
      /无权/,
    ));
  it("allows admin without escalating a teacher", () =>
    expect(() => assertClassAccess("admin", "admin", [])).not.toThrow());
  it("never trusts a submitted owner id", () =>
    expect(trustedOwnerId("session-user", "victim")).toBe("session-user"));
});
