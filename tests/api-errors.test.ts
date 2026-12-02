import { describe, expect, it } from "vitest";
import { AppError, errorResponse } from "@/server/errors";

describe("API errors", () => {
  it("returns a friendly structured authorization error", async () => {
    const response = errorResponse(
      new AppError("FORBIDDEN", 403, "无权访问该资源"),
    );
    expect(response.status).toBe(403);
    const body = await response.json();
    expect(body.error.code).toBe("FORBIDDEN");
    expect(body.error.requestId).toBeTruthy();
  });

  it("returns 400 instead of 500 for malformed JSON", async () => {
    const response = errorResponse(new SyntaxError("Unexpected token"));
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error.code).toBe("INVALID_REQUEST");
    expect(body.error.message).toBe("请求参数格式不正确");
  });
});
