import { test, expect } from "@playwright/test";

test("isolated verification panel links to a GLB that renders through WebGL", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/verification");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("基础服务验证");
  await page.getByRole("link", { name: "GLB 加载测试" }).click();
  await page.getByRole("button", { name: "加载 / 重试 GLB" }).click();
  await expect(page.getByRole("status")).toContainText("GLB 已加载并渲染", { timeout: 30000 });
  await expect(page.locator("canvas")).toBeVisible();
  await page.screenshot({ path: "test-results/glb-verification.png" });
  expect(errors).toEqual([]);
});

test("verification panel stays within the mobile viewport", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/verification");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expect(page.getByRole("link", { name: "GLB 加载测试" })).toBeVisible();
  await page.screenshot({ path: "test-results/verification-mobile.png" });
});
