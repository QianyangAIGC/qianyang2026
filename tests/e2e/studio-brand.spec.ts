import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { AssetRow } from "../../src/features/assets/contracts";

const origin = new URL(process.env.STUDIO_VERIFY_BASE_URL ?? "http://127.0.0.1:3000").origin;
test.setTimeout(110_000);

test("brand layout, navigation, published company data and real showreel playback", async ({ page, request }) => {
  const username = process.env.STUDIO_E2E_ADMIN_USERNAME;
  const password = process.env.STUDIO_E2E_ADMIN_PASSWORD;
  if (!username || !password) throw new Error("Provide temporary Studio E2E credentials");
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const [device, width, height] of [["desktop", 1440, 960], ["tablet", 820, 1060], ["mobile", 390, 844]] as const) {
    await page.setViewportSize({ width, height });
    expect((await page.goto("/"))?.status()).toBe(200);
    await expect(page.locator("h1")).toContainText("Imagination.");
    const image = page.getByRole("img", { name: "带有琥珀矿物纹理的悬浮石雕" });
    await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBeGreaterThan(0);
    await expect(page.getByRole("heading", { name: "精选商业作品" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Let's Work Together" })).toBeVisible();
    const hero = await page.locator("h1").boundingBox();
    const visual = await image.boundingBox();
    if (width >= 800 && hero && visual) {
      expect(hero.x).toBeLessThan(visual.x);
      expect(hero.y).toBeLessThan(visual.y + visual.height / 2);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    const lastImage = page.locator("main img").last();
    await lastImage.scrollIntoViewIfNeeded();
    await expect.poll(() => lastImage.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBeGreaterThan(0);
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({ path: `artifacts/studio-brand/${device}.png`, fullPage: true });
  }
  await page.setViewportSize({ width: 1440, height: 960 });
  const nav = page.getByRole("navigation", { name: "主导航" });
  await expect(nav.getByRole("link", { name: "AI 顾问" })).toHaveAttribute("href", "/assistant");
  for (const href of ["/projects", "/services", "/technology", "/lab", "/showroom", "/about", "/contact"]) {
    expect((await request.get(href)).status()).toBe(200);
  }
  expect((await request.get("/api/v1/admin/brand/company")).status()).toBe(401);
  expect((await request.put("/api/v1/admin/brand/settings", { headers: { Origin: origin }, data: {} })).status()).toBe(401);

  await page.goto("/admin/login");
  await page.getByLabel("用户名").fill(username);
  await page.getByLabel("密码").fill(password);
  await page.getByRole("button", { name: "登录后台" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  const suffix = randomUUID().slice(0, 8);
  const filmName = `showreel-${suffix}.webm`;
  const modelName = `hero-model-${suffix}.glb`;
  await page.getByRole("link", { name: "素材资源库", exact: true }).click();
  await expect(page.getByLabel("选择待上传素材")).toBeEnabled();
  await page.getByLabel("选择待上传素材").setInputFiles([
    { name: filmName, mimeType: "video/webm", buffer: readFileSync("tests/fixtures/assets/color-bars.webm") },
    { name: modelName, mimeType: "model/gltf-binary", buffer: readFileSync("public/models/verification.glb") },
  ]);
  await page.getByRole("button", { name: "开始上传" }).click();
  await expect(page.getByRole("row").filter({ hasText: modelName })).toBeVisible({ timeout: 30_000 });
  const response = await page.request.get(`/api/v1/admin/assets?q=${suffix}`);
  const { data: { rows } } = await response.json() as { data: { rows: AssetRow[] } };
  const video = rows.find((asset) => asset.fileName === filmName)!;
  expect(rows).toHaveLength(2);
  for (const asset of rows) {
    expect((await page.request.patch(`/api/v1/admin/assets/${asset.id}`, {
      headers: { Origin: origin }, data: { name: asset.name, category: null, tags: [], visibility: "public" },
    })).status()).toBe(200);
  }

  await page.getByRole("link", { name: "企业信息", exact: true }).click();
  await page.getByLabel("企业名称").fill("AIGC Studio 验收企业");
  await page.getByLabel("企业短介").fill("企业资料发布链路验收用短介。");
  await page.getByLabel("企业详细介绍").fill("仅用于隔离测试库中的企业介绍。");
  await page.getByRole("button", { name: "添加制作流程" }).click();
  await page.getByLabel("流程步骤 1").fill("数字场景预演");
  await page.getByLabel("步骤说明 1").fill("核对镜头、材质与光线。");
  await page.getByRole("button", { name: "添加团队成员" }).click();
  await page.getByLabel("姓名", { exact: true }).fill("内部验收成员");
  await page.getByLabel("职位", { exact: true }).fill("测试岗位");
  await page.getByRole("button", { name: "保存设置" }).click();
  await expect(page.getByRole("status").filter({ hasText: "企业资料已保存" })).toBeVisible();

  await page.getByRole("link", { name: "网站设置", exact: true }).click();
  await page.getByLabel("公开商务邮箱").fill("studio@example.test");
  await page.getByLabel("选择首页主视觉").selectOption({ label: `${modelName} · 公开` });
  await page.getByLabel("选择宣传片视频").selectOption({ label: `${filmName} · 公开` });
  await page.getByText("页首 · 商业作品", { exact: true }).click();
  await page.getByLabel("导航名称").filter({ visible: true }).fill("作品片单");
  await page.getByRole("button", { name: "保存网站草稿" }).click();
  await page.getByRole("button", { name: "发布网站设置" }).click();
  await expect(page.getByRole("status").filter({ hasText: "网站设置已发布" })).toBeVisible();

  await page.goto("/");
  await expect(nav.getByRole("link", { name: "作品片单" })).toHaveAttribute("href", "/projects");
  await expect(page.getByText("数字场景预演", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "加载 / 重试 主视觉模型" }).click();
  await expect(page.getByText(/主视觉模型 已加载并渲染/)).toBeVisible();
  await page.getByRole("button", { name: "播放宣传片" }).click();
  const movie = page.getByRole("dialog").locator("video");
  await expect(movie).toHaveAttribute("src", `/api/v1/assets/${video.id}`);
  await expect.poll(() => movie.evaluate((element: HTMLVideoElement) => element.videoWidth)).toBe(64);
  await movie.evaluate((element: HTMLVideoElement) => element.play());
  await expect.poll(() => movie.evaluate((element: HTMLVideoElement) => element.currentTime)).toBeGreaterThan(0.1);
  await page.keyboard.press("Escape");
  await nav.getByRole("link", { name: "企业介绍" }).click();
  await expect(page.getByRole("heading", { name: "AIGC Studio 验收企业", exact: true })).toBeVisible();
  await expect(page.getByText("内部验收成员", { exact: true })).toHaveCount(0);
  await page.screenshot({ path: "artifacts/studio-brand/about.png", fullPage: true });
  await nav.getByRole("link", { name: "商务咨询" }).click();
  await expect(page.getByRole("main").getByRole("link", { name: "studio@example.test" })).toHaveAttribute("href", "mailto:studio@example.test");
});
