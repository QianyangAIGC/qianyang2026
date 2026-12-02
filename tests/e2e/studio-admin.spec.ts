import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

const username = process.env.STUDIO_E2E_ADMIN_USERNAME;
const password = process.env.STUDIO_E2E_ADMIN_PASSWORD;
const origin = new URL(process.env.STUDIO_VERIFY_BASE_URL ?? "http://127.0.0.1:3000").origin;

async function login(page: Page) {
  if (!username || !password) throw new Error("Provide temporary Studio E2E credentials");
  await page.goto("/admin/login");
  await page.getByLabel("用户名").fill(username);
  await page.getByLabel("密码").fill(password);
  await page.getByRole("button", { name: "登录后台" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole("heading", { name: "企业控制台" })).toBeVisible();
}

test("anonymous pages and APIs refuse access, and a logged-out cookie cannot be replayed", async ({ page, request }) => {
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/login$/);
  await page.goto("/admin/settings");
  await expect(page).toHaveURL(/\/admin\/login$/);
  for (const api of ["admin/dashboard", "admin/projects", "admin/media", "auth/me"]) {
    const response = await request.get(`/api/v1/${api}`, { headers: { Cookie: "hm_session=legacy-cookie" } });
    expect(response.status()).toBe(401);
    expect(response.headers()["cache-control"]).toContain("no-store");
  }
  const resource = "/api/v1/admin/projects/72945c58-f02d-4e79-a049-3b968d294073";
  for (const [url, method] of [
    ["/api/v1/admin/projects", "POST"], [resource, "PATCH"], [resource, "DELETE"], [`${resource}/status`, "POST"],
    ["/api/v1/auth/logout", "POST"],
  ]) {
    expect((await request.fetch(url, { method, headers: { Origin: origin }, data: {} })).status()).toBe(401);
  }
  expect((await request.post("/api/v1/auth/login", { headers: { Origin: "https://example.invalid" }, data: {} })).status()).toBe(403);
  await page.getByLabel("用户名").fill("unknown-fixture-user");
  await page.getByLabel("密码").fill("incorrect-ephemeral-value");
  await page.getByRole("button", { name: "登录后台" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("用户名或密码错误");

  await login(page);
  const cookie = (await page.context().cookies()).find((item) => item.name.endsWith("studio_session"));
  expect(cookie?.httpOnly).toBe(true);
  expect(cookie?.sameSite).toBe("Lax");
  if (!cookie) throw new Error("Admin session cookie missing");
  const raw = `${cookie.name}=${cookie.value}`;
  expect((await request.get("/api/v1/auth/me", { headers: { Cookie: raw } })).status()).toBe(200);
  expect((await request.post("/api/v1/auth/logout", {
    headers: { Cookie: raw, Origin: "https://example.invalid" },
  })).status()).toBe(403);
  await page.getByRole("button", { name: "退出登录" }).click();
  await expect(page).toHaveURL(/\/admin\/login$/);
  expect((await request.get("/api/v1/auth/me", { headers: { Cookie: raw } })).status()).toBe(401);
});

test("desktop CMS edits, publishes and deletes a real project and updates dashboard totals", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  await login(page);
  const baseline = (await (await page.request.get("/api/v1/admin/dashboard")).json()).data;
  if (process.env.STUDIO_E2E_EXPECTED_COUNTS) {
    expect(baseline).toMatchObject(JSON.parse(process.env.STUDIO_E2E_EXPECTED_COUNTS));
  }
  expect(typeof baseline.assetTotal).toBe("number");
  expect(typeof baseline.knowledgeTotal).toBe("number");
  for (const [label, field] of [["作品总数", "projectTotal"], ["已发布项目", "publishedTotal"], ["数字资产", "assetTotal"], ["企业知识库", "knowledgeTotal"]]) {
    await expect(page.locator("dl > div").filter({ hasText: label }).locator("dd")).toHaveText(String(baseline[field]));
  }
  await page.screenshot({ path: "artifacts/studio-admin/desktop.png", style: "nextjs-portal { display: none; }" });
  await page.getByRole("link", { name: "进入作品管理" }).click();
  await page.getByRole("button", { name: "新建作品" }).click();
  const slug = `phase05-browser-${randomUUID().slice(0, 8)}`;
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("作品名称").fill("浏览器验收作品");
  await dialog.getByLabel("链接标识").fill("错误链接");
  await dialog.getByRole("button", { name: "保存作品" }).click();
  await expect(dialog.getByLabel("链接标识")).toHaveAttribute("aria-invalid", "true");
  await dialog.getByLabel("链接标识").fill(slug);
  await dialog.getByLabel("作品已获公开展示授权").check();
  await expect(dialog.getByLabel("选择封面素材")).toBeVisible();
  if (process.env.STUDIO_E2E_EXPECTED_COUNTS) {
    await expect(dialog.getByRole("option", { name: "e2e-cover.webp · 公开" })).toBeAttached();
    await dialog.getByLabel("选择封面素材").selectOption({ label: "e2e-cover.webp · 公开" });
  }
  await dialog.getByRole("button", { name: "保存作品" }).click();
  await expect(page.getByRole("status").filter({ hasText: "作品草稿已创建" })).toBeVisible();
  await page.getByLabel("作品关键词").fill(slug);
  await page.getByRole("button", { name: "筛选", exact: true }).click();
  const row = page.getByRole("row").filter({ hasText: slug });
  await expect(row).toContainText("草稿");
  await row.getByRole("button", { name: "编辑" }).click();
  await dialog.getByLabel("作品名称").fill("已编辑验收作品");
  await dialog.getByRole("button", { name: "保存作品" }).click();
  await expect(row).toContainText("已编辑验收作品");
  await row.getByRole("button", { name: "发布", exact: true }).click();
  await dialog.getByRole("button", { name: "确认", exact: true }).click();
  await expect(row).toContainText("已发布");
  const stats = (await (await page.request.get("/api/v1/admin/dashboard")).json()).data;
  expect(stats.projectTotal).toBe(baseline.projectTotal + 1);
  expect(stats.publishedTotal).toBe(baseline.publishedTotal + 1);
  await page.screenshot({ path: "artifacts/studio-admin/projects.png", style: "nextjs-portal { display: none; }" });
  await row.getByRole("button", { name: "隐藏" }).click();
  await dialog.getByRole("button", { name: "确认", exact: true }).click();
  await expect(row).toContainText("已隐藏");
  await row.getByRole("button", { name: "删除", exact: true }).click();
  await dialog.getByRole("button", { name: "取消" }).click();
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: "删除", exact: true }).click();
  await dialog.getByRole("button", { name: "确认删除" }).click();
  await expect(page.getByText("暂无符合条件的作品")).toBeVisible();
});

test("mobile menu shows protected pending modules without page overflow", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await login(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: "artifacts/studio-admin/mobile.png", fullPage: true, style: "nextjs-portal { display: none; }" });
  await page.getByRole("button", { name: "菜单", exact: true }).click();
  const nav = page.getByRole("dialog").getByRole("navigation", { name: "后台菜单" });
  await expect(nav.getByRole("link")).toHaveCount(16);
  await nav.getByRole("link", { name: "企业知识库" }).click();
  await expect(page.getByRole("heading", { name: "企业知识库" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "知识库与访问权限" })).toBeVisible();
});
