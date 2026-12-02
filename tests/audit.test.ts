import { describe, expect, it } from "vitest";
import { sanitizeMetadata } from "@/server/audit";

describe("audit redaction", () => {
  it("removes secrets and retains safe context", () => {
    expect(
      sanitizeMetadata({
        classId: "c1",
        password: "secret",
        fullToken: "token",
        authorization: "bearer",
        internalEmail: "uuid@auth.invalid",
        nested: {
          safe: "value",
          cookie: "session",
          disguisedEmail: "uuid@internal.example",
        },
      }),
    ).toEqual({
      classId: "c1",
      nested: { safe: "value", disguisedEmail: "[REDACTED]" },
    });
  });
});
