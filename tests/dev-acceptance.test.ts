import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const page = readFileSync("src/app/dev/acceptance/page.tsx", "utf8");
const resetRoute = readFileSync(
  "src/app/api/dev/acceptance/reset/route.ts",
  "utf8",
);
const acceptance = readFileSync("src/server/dev/acceptance.ts", "utf8");
const gitignore = readFileSync(".gitignore", "utf8");

describe("development acceptance console safety", () => {
  it("returns 404 outside development in both page and API", () => {
    expect(page).toContain('process.env.NODE_ENV !== "development"');
    expect(page).toContain("notFound()");
    expect(resetRoute).toContain('process.env.NODE_ENV !== "development"');
    expect(resetRoute).toContain("status: 404");
  });

  it("restricts reset requests to localhost and a local origin or CLI marker", () => {
    expect(resetRoute).toContain('url.hostname === "localhost"');
    expect(resetRoute).toContain('url.hostname === "127.0.0.1"');
    expect(resetRoute).toContain("browserAllowed");
    expect(resetRoute).toContain("cliAllowed");
  });

  it("stores generated credentials only in a gitignored local directory", () => {
    expect(acceptance).toContain('.local", "acceptance-credentials.json"');
    expect(acceptance).toContain("randomBytes");
    expect(gitignore).toContain("/.local/");
  });

  it("keeps student tokens out of acceptance-page markup", () => {
    expect(page).not.toContain("studentTokens");
    expect(page).toContain("/api/dev/acceptance/student/basic");
    expect(page).toContain("/api/dev/acceptance/login/");
    expect(page).toContain("通过本地重定向隐藏Token");
  });
});
