import { describe, expect, it } from "vitest";
import { MAX_IMAGE_BYTES, validateImageFile } from "@/features/courseware/image-upload";

describe("image upload validation", () => {
  it.each([
    ["sample.png", "image/png"],
    ["sample.jpg", "image/jpeg"],
    ["sample.jpeg", "image/jpeg"],
    ["sample.webp", "image/webp"],
  ])("accepts %s", (name, type) => {
    expect(validateImageFile({ name, type, size: 1024 })).toBeNull();
  });

  it("rejects unsupported and mismatched files with a Chinese reason", () => {
    expect(validateImageFile({ name: "x.gif", type: "image/gif", size: 100 })).toMatch(/仅支持/);
    expect(validateImageFile({ name: "x.png", type: "image/jpeg", size: 100 })).toMatch(/不一致/);
    expect(validateImageFile({ name: "x.webp", type: "image/webp", size: MAX_IMAGE_BYTES + 1 })).toMatch(/10MB/);
  });
});
