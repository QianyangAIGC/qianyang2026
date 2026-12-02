import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { safeHttpsUrl } from "../src/features/browser/safe-url";

const presentation = readFileSync(
  "src/app/teacher/courseware/[id]/present/presentation.tsx",
  "utf8",
);
const teaching = readFileSync("src/server/teacher/teaching.ts", "utf8");
const eligibleRoute = readFileSync(
  "src/app/api/teacher/lessons/[id]/eligible-classes/route.ts",
  "utf8",
);
const dashboard = readFileSync("src/app/teacher/teacher-dashboard.tsx", "utf8");
const renderer = readFileSync(
  "src/components/courseware/slide-renderer.tsx",
  "utf8",
);
const copyUtility = readFileSync(
  "src/features/browser/copy-text.ts",
  "utf8",
);
const studentPage = readFileSync("src/app/class-access/page.tsx", "utf8");

describe("UAT launch-blocker regression", () => {
  it("accepts only complete HTTPS resource links", () => {
    expect(safeHttpsUrl("https://example.feishu.cn/docx/abc")).toBe(
      "https://example.feishu.cn/docx/abc",
    );
    expect(safeHttpsUrl("http://example.feishu.cn/docx/abc")).toBeNull();
    expect(safeHttpsUrl("javascript:alert(1)")).toBeNull();
    expect(safeHttpsUrl("not-a-url")).toBeNull();
  });

  it("keeps eligible-class lookup authenticated and ownership-scoped", () => {
    expect(eligibleRoute).toContain('requireSession("teacher")');
    expect(teaching).toContain('.eq("owner_teacher_id", actorId)');
    expect(teaching).toContain('.eq("teacher_user_id", actorId)');
    expect(teaching).toContain("type.course_id === lesson.course_id");
  });

  it("does not offer unrelated dashboard classes during publication", () => {
    expect(presentation).toContain("/eligible-classes");
    expect(presentation).not.toContain('fetch("/api/teacher/dashboard")');
    expect(presentation).toContain("useState<string[]>([])");
    expect(presentation).toContain("selectedClasses.map((item) => item.name)");
    expect(presentation).toContain("核对所选班级");
  });

  it("retains publication idempotency and backend API enforcement", () => {
    expect(presentation).toContain(
      "publishKey.current ??= crypto.randomUUID()",
    );
    expect(presentation).toContain("idempotencyKey: publishKey.current");
    expect(teaching).toMatch(/\.rpc\(\s*"publish_lesson_to_classes"/);
  });

  it("keeps generated class links visible and confirms token replacement", () => {
    expect(dashboard).toContain("以前生成的链接会立即失效");
    expect(dashboard).toContain('readOnly');
    expect(dashboard).toContain("copyText");
  });

  it("supports Clipboard API and a WebView fallback", () => {
    expect(copyUtility).toContain("navigator.clipboard?.writeText");
    expect(copyUtility).toContain('document.execCommand("copy")');
    expect(renderer).toContain("请长按上方文字复制");
  });

  it("uses safe external links and a readable mobile student layout", () => {
    expect(renderer).toContain("safeHttpsUrl");
    expect(renderer).not.toContain('e.content.url || "#"');
    expect(renderer).toContain('referrerPolicy="no-referrer"');
    expect(studentPage).toContain("mobileReadable");
    expect(studentPage).toContain("overflow-x-hidden");
  });
});
