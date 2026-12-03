import { writeFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

const pages = [
  ["home", "/", "Imagination"], ["projects", "/projects", "商业作品"], ["services", "/services", "企业服务"],
  ["technology", "/technology", "技术能力"], ["lab", "/lab", "Experience Lab"],
  ["showroom", "/showroom", "3D 数字展厅"], ["assistant", "/assistant", "Build Your Next Project"],
  ["about", "/about", "企业介绍"], ["contact", "/contact", "商务合作"],
  ["admin", "/admin", "企业控制台"], ["settings", "/admin/settings", "网站设置"],
] as const;

const viewports = [["desktop", 1440, 1000], ["tablet", 768, 1024], ["mobile", 360, 800]] as const;
const directory = process.env.STUDIO_QA_BASELINE === "true" ? ".local/qa15/baseline" : "artifacts/studio-qa";

test("checks studio pages and administrator layout at three viewport sizes", async ({ page, request }) => {
  test.setTimeout(140_000);
  const { STUDIO_E2E_ADMIN_USERNAME: username, STUDIO_E2E_ADMIN_PASSWORD: password } = process.env;
  if (!username || !password) throw new Error("Temporary admin credentials required");
  for (const path of ["/verification", "/verification/glb", "/api/verification/dynamic", "/design-system", "/dev/acceptance",
    "/api/dev/acceptance/status", "/api/dev/acceptance/student/basic"]) {
    expect.soft((await request.get(path)).status(), path).toBe(404);
  }
  expect((await request.post("/api/dev/acceptance/reset")).status()).toBe(404);
  for (const resource of ["projects", "assets", "knowledge", "ai-profiles", "api-providers", "site-revisions", "leads"]) {
    expect.soft((await request.get(`/api/v1/admin/${resource}`)).status(), resource).toBe(401);
  }
  const loginHeaders = (await request.get("/admin/login")).headers();
  expect(loginHeaders["x-frame-options"]).toBe("DENY");
  expect(loginHeaders["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(loginHeaders["x-robots-tag"]).toContain("noindex");
  await page.goto("/admin/login");
  await page.getByLabel("用户名").fill(username);
  await page.getByLabel("密码").fill(password);
  await page.getByRole("button", { name: "登录后台" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const metrics = [];
  for (const [device, width, height] of viewports) {
    await page.setViewportSize({ width, height });
    for (const [name, path, heading] of pages) {
      const response = await page.goto(path, { waitUntil: "load" });
      const label = `${device} ${path}`;
      expect.soft(response?.status(), label).toBe(200);
      await expect.soft(page.getByRole("heading", { level: 1 }), label).toContainText(heading);
      await page.evaluate(() => document.fonts.ready);
      const snapshot = await page.evaluate(() => {
        const theme = document.querySelector(".studio-theme");
        const tokens = theme && getComputedStyle(theme);
        const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
        const resources = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
        const imageRequests = resources.filter((entry) => entry.initiatorType === "img" || entry.name.includes("/_next/image?"));
        const icon = document.querySelector('a[aria-label="搜索作品"] svg');
        return {
          scrollWidth: document.documentElement.scrollWidth, viewport: window.innerWidth,
          canvasColor: tokens?.backgroundColor, bodyColor: getComputedStyle(document.body).backgroundColor,
          background: tokens?.getPropertyValue("--background").trim(), foreground: tokens?.getPropertyValue("--foreground").trim(),
          accent: tokens?.getPropertyValue("--accent").trim(),
          displaySize: parseFloat(getComputedStyle(document.querySelector("h1") ?? document.body).fontSize),
          ttfbMs: Math.round(nav.responseStart), loadMs: Math.round(nav.loadEventEnd),
          imageKiB: Math.round(imageRequests.reduce((bytes, entry) => bytes + entry.encodedBodySize, 0) / 1024),
          scriptsKiB: Math.round(resources.filter((entry) => entry.initiatorType === "script").reduce((bytes, entry) => bytes + entry.encodedBodySize, 0) / 1024),
          modelRequests: resources.filter(({ name }) => /\.(?:glb|gltf)(?:\?|$)|\/studio-codecs\//i.test(name)).length,
          searchIconWidth: Math.round(icon?.getBoundingClientRect().width ?? 0),
          searchIconHasShape: !!icon?.querySelector("circle, path, line"),
        };
      });
      metrics.push({ device, path, ...snapshot });
      expect.soft(snapshot.scrollWidth, label).toBe(width);
      expect.soft(snapshot.background?.toUpperCase(), label).toBe("#FFFFFF");
      expect.soft(snapshot.canvasColor, label).toBe("rgb(255, 255, 255)");
      expect.soft(snapshot.bodyColor, label).toBe("rgb(255, 255, 255)");
      expect.soft(snapshot.foreground?.toUpperCase(), label).toBe("#1A1A1A");
      expect.soft(snapshot.accent?.toUpperCase(), label).toBe("#E87E22");
      expect.soft(snapshot.modelRequests, label).toBe(0);
      if (!path.startsWith("/admin")) {
        expect.soft(snapshot.searchIconWidth, label).toBeGreaterThan(0);
        expect.soft(snapshot.searchIconHasShape, label).toBe(true);
      }
      if (path === "/") {
        await expect.soft(page.getByRole("link", { name: "浏览商业作品" })).toHaveAttribute("href", "/projects");
        await expect.soft(page.getByRole("button", { name: "播放宣传片" })).toHaveCount(0);
      }
      if (device !== "tablet") await page.screenshot({ path: `${directory}/${name}-${device}.png`, animations: "disabled" });
    }
  }
  expect.soft(errors).toEqual([]);
  await writeFile(`${directory}/browser-metrics.json`, JSON.stringify(metrics, null, 2) + "\n");
});
