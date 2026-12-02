import { describe, expect, it } from "vitest";
import { coursewareDocumentSchema } from "@/features/courseware/types";
import { makeDefaultDocument } from "@/server/teacher/courseware";
import { createSlideFromTemplate } from "@/features/courseware/templates";

describe("courseware document", () => {
  it("creates a valid structured default document", () => {
    const document = makeDefaultDocument("第一课");
    expect(coursewareDocumentSchema.parse(document).slides).toHaveLength(1);
  });
  it("rejects insecure external links", () => {
    const document = makeDefaultDocument("安全链接");
    document.slides[0].elements.push({
      id: crypto.randomUUID(),
      type: "image",
      content: { url: "http://unsafe.example/a.png" },
      style: {},
      position: { x: 0, y: 0, width: 320, height: 180 },
      zIndex: 2,
    });
    expect(() => coursewareDocumentSchema.parse(document)).toThrow(/HTTPS/);
  });
  it("rejects executable element types", () => {
    const document = makeDefaultDocument("XSS");
    (document.slides[0].elements as unknown[]).push({
      id: crypto.randomUUID(),
      type: "script",
      content: { text: "alert(1)" },
      style: {},
      position: { x: 0, y: 0, width: 320, height: 180 },
      zIndex: 2,
    });
    expect(() => coursewareDocumentSchema.parse(document)).toThrow();
  });
  it.each(["blank", "title", "content", "two-column"] as const)(
    "creates a schema-valid %s page template",
    (template) => {
      const document = makeDefaultDocument("模板");
      document.slides = [createSlideFromTemplate(template, 0)];
      expect(coursewareDocumentSchema.parse(document).slides[0].sortOrder).toBe(
        0,
      );
    },
  );

  it("allows unfinished links to autosave but rejects unsafe non-empty links", () => {
    const document = makeDefaultDocument("草稿");
    document.slides[0].elements.push({
      id: crypto.randomUUID(),
      type: "feishu",
      content: { title: "待补充", url: "" },
      style: {},
      position: { x: 0, y: 0, width: 320, height: 180 },
      zIndex: 2,
    });
    expect(() => coursewareDocumentSchema.parse(document)).not.toThrow();
    document.slides[0].elements[1].content.url = "javascript:alert(1)";
    expect(() => coursewareDocumentSchema.parse(document)).toThrow(/HTTPS/);
  });
});
