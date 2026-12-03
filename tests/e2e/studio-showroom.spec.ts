import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { animatedCompressedShowroomFixture } from "../fixtures/showroom/fixture";

const origin = new URL(process.env.STUDIO_VERIFY_BASE_URL ?? "http://127.0.0.1:3000").origin;
const headers = { Origin: origin };
const endpoint = "/api/v1/admin/models";
test.setTimeout(100_000);
test.use({ actionTimeout: 8000, launchOptions: { args: ["--enable-unsafe-swiftshader"] } });

async function upload(request: APIRequestContext, name: string, bytes: Buffer, publicAsset = true) {
  const created = await request.post("/api/v1/admin/assets", { headers, data: { uploadToken: randomUUID(), fileName: name,
    size: bytes.length, ...(!publicAsset ? { authorizedArchive: true } : {}) } });
  expect(created.status(), await created.text()).toBe(201);
  const { data: { id } } = await created.json();
  const url = `/api/v1/admin/assets/${id}`;
  expect((await request.put(`${url}/parts/1`, { headers: { ...headers, "Content-Type": "application/octet-stream" }, data: bytes })).ok()).toBe(true);
  expect((await request.post(`${url}/complete`, { headers })).ok()).toBe(true);
  if (publicAsset) {
    expect((await request.patch(url, { headers, data: { name, category: null, tags: [], visibility: "public" } })).ok()).toBe(true);
  }
  return id as string;
}

async function transition(page: Page, slug: string, action: "发布" | "隐藏") {
  const model = page.getByRole("row").filter({ hasText: slug });
  await model.getByRole("button", { name: action, exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "确认", exact: true }).click();
  await expect(model).toContainText(action === "发布" ? "已发布" : "已隐藏");
}

async function frameDifference(page: Page, before: Buffer, after: Buffer) {
  return page.evaluate(async (samples) => {
    const [first, second] = await Promise.all(samples.map(async (sample) => {
      const bytes = Uint8Array.from(atob(sample), (character) => character.charCodeAt(0));
      return createImageBitmap(new Blob([bytes], { type: "image/png" }));
    }));
    const { width, height } = first;
    if (width !== second.width || height !== second.height) { first.close(); second.close(); return 1; }
    const surface = new OffscreenCanvas(width, height);
    const context = surface.getContext("2d", { willReadFrequently: true })!;
    context.drawImage(first, 0, 0);
    const original = context.getImageData(0, 0, width, height).data;
    context.drawImage(second, 0, 0);
    const comparison = context.getImageData(0, 0, width, height).data;
    first.close();
    second.close();
    let delta = 0;
    for (let pixel = 0; pixel < original.length; pixel += 4) {
      for (let channel = 0; channel < 3; channel++) delta += Math.abs(original[pixel + channel] - comparison[pixel + channel]);
    }
    return delta / (width * height * 3 * 255);
  }, [before.toString("base64"), after.toString("base64")]);
}

test("publishes a real compressed animated model and protects original engineering files", async ({ page, request, browser }) => {
  expect((await request.get(endpoint)).status()).toBe(401);
  const { STUDIO_E2E_ADMIN_USERNAME: username, STUDIO_E2E_ADMIN_PASSWORD: password } = process.env;
  if (!username || !password) throw new Error("Temporary admin credentials required");
  await page.goto("/admin/login");
  await page.getByLabel("用户名").fill(username);
  await page.getByLabel("密码").fill(password);
  await page.getByRole("button", { name: "登录后台" }).click();
  await expect(page).toHaveURL(/\/admin$/);

  const suffix = randomUUID().slice(0, 8);
  const slug = `stage-light-${suffix}`;
  const path = `/showroom/${slug}`;
  const modelName = `showroom-${suffix}.glb`;
  const posterName = `poster-${suffix}.webp`;
  const videoName = `preview-${suffix}.webm`;
  const fileName = `engineering-${suffix}.obj`;
  const model = await upload(page.request, modelName, animatedCompressedShowroomFixture());
  const poster = await upload(page.request, posterName, readFileSync("public/design-preview/limestone-light.webp"));
  await upload(page.request, videoName, readFileSync("tests/fixtures/assets/color-bars.webm"));
  const raw = await upload(page.request, fileName, Buffer.from("# Isolated engineering test\no Original\nv 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n"), false);
  const { data: project } = await (await page.request.post("/api/v1/admin/projects", { headers, data: {
    title: `虚拟展台项目 ${suffix}`, slug: `showroom-case-${suffix}`, coverAssetId: poster, summary: "展厅验收案例", position: 0, publicAuthorized: true,
  } })).json();
  expect((await page.request.post(`/api/v1/admin/projects/${project.id}/status`, { headers, data: { action: "publish", expectedVersion: project.version } })).ok()).toBe(true);
  await page.goto("/admin/models");
  await page.getByRole("button", { name: "新建 3D 展品" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("展品名称").fill("舞台装置材质验证");
  await dialog.getByLabel("链接标识").fill(slug);
  await dialog.locator("select[name=category]").selectOption("ue");
  await dialog.getByLabel("简介").fill("拍摄用虚拟展台的灯光与双材质工程验证。");
  await dialog.getByLabel("选择模型文件").selectOption({ label: `${modelName} · 公开` });
  await dialog.getByLabel("选择静态封面").selectOption({ label: `${posterName} · 公开` });
  await dialog.getByLabel("选择预览视频").selectOption({ label: `${videoName} · 公开` });
  await dialog.getByLabel("选择原始工程附件").selectOption({ label: `${fileName} · 私有` });
  await dialog.getByLabel("制作软件").fill("Blender, Unreal Engine");
  await dialog.getByLabel("面数").fill("12");
  await dialog.getByLabel("材质说明").fill("金属底座与贴图装置。");
  await dialog.getByRole("textbox", { name: /工程参数/ }).fill("色彩空间 | sRGB");
  await dialog.getByRole("textbox", { name: /热点标记/ }).fill("材质区 | 0 | 0.3 | 1 | 装置材质取样位置");
  await dialog.getByLabel("默认动画名称").fill("Lift");
  await dialog.getByLabel("展品已获公开授权").check();
  await dialog.getByLabel("允许授权账号下载原始工程").check();
  await dialog.getByRole("checkbox", { name: /虚拟展台项目/ }).check();
  await dialog.getByRole("button", { name: "保存配置" }).click();
  await expect(page.getByText("展品配置已保存。")).toBeVisible();
  expect((await request.get(path)).status()).toBe(404);
  await transition(page, slug, "发布");

  const download = `/api/v1/showroom/${slug}/engineering`;
  expect((await request.get(download)).status()).toBe(401);
  expect((await request.get(`/api/v1/assets/${raw}`)).status()).toBe(404);
  const engineering = await page.request.get(download);
  expect(engineering.ok()).toBe(true);
  expect(engineering.headers()["content-disposition"]).toMatch(/^attachment/);
  expect(await engineering.text()).toContain("o Original");
  expect((await page.request.delete(`/api/v1/admin/assets/${raw}`, { headers })).status()).toBe(409);

  const guest = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const traffic: string[] = [];
  guest.on("response", (response) => { if (response.ok()) traffic.push(new URL(response.url()).pathname); });
  await guest.goto("/showroom?category=character");
  await expect(guest.getByText("暂无符合条件的公开展品。")).toBeVisible();
  await guest.getByRole("link", { name: "UE 工程", exact: true }).click();
  const card = guest.getByRole("link", { name: /舞台装置材质验证/ });
  await expect(card).toBeVisible();
  await expect(guest.getByRole("main").locator("canvas")).toHaveCount(0);
  expect(traffic).not.toContain(`/api/v1/assets/${model}`);
  await guest.screenshot({ path: "artifacts/studio-showroom/listing.png", fullPage: true });
  await card.click();
  await expect(guest.getByText("原始工程仅向授权企业账号开放。")).toBeVisible();
  await expect(guest.getByRole("link", { name: /虚拟展台项目/ })).toHaveAttribute("href", `/projects/showroom-case-${suffix}`);
  await expect(guest.getByText("sRGB", { exact: true })).toBeVisible();
  const video = guest.locator('video[aria-label="展品视频演示"]');
  await expect(video).toBeVisible();
  await video.evaluate((element: HTMLVideoElement) => { element.preload = "metadata"; element.load(); });
  await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.readyState)).toBeGreaterThan(0);
  await expect(guest.getByRole("img", { name: "展品静态预览" })).toBeVisible();
  expect(traffic).not.toContain(`/api/v1/assets/${model}`);
  await guest.getByRole("button", { name: "加载实时 3D" }).click();
  await expect(guest.getByText("实时 3D 已加载", { exact: true })).toBeVisible({ timeout: 20_000 });
  const canvas = guest.getByRole("region", { name: "3D 模型查看器" }).locator("canvas");
  await expect(canvas).toBeVisible();
  expect(traffic).toEqual(expect.arrayContaining([
    `/api/v1/assets/${model}`, "/showroom/decoders/draco/draco_decoder.wasm",
    "/showroom/decoders/basis/basis_transcoder.wasm", "/studio/studio-small-03-1k.hdr",
  ]));

  await guest.getByRole("button", { name: "暂停动画" }).click();
  await guest.getByLabel("动画片段").selectOption({ label: "Turn" });
  const beforeAnimation = await canvas.screenshot();
  await guest.getByRole("button", { name: "播放动画" }).click();
  await expect.poll(async () => (await canvas.screenshot()).equals(beforeAnimation)).toBe(false);
  await guest.getByRole("button", { name: "暂停动画" }).click();
  const initial = await canvas.screenshot();
  const box = (await canvas.boundingBox())!;
  await guest.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await guest.mouse.down();
  await guest.mouse.move(box.x + box.width / 2 + 130, box.y + box.height / 2 + 35, { steps: 8 });
  await guest.mouse.up();
  const afterOrbit = await canvas.screenshot();
  const orbitDelta = await frameDifference(guest, initial, afterOrbit);
  expect(orbitDelta).toBeGreaterThan(0.004);
  await guest.getByRole("button", { name: "放大" }).click();
  await expect.poll(async () => frameDifference(guest, afterOrbit, await canvas.screenshot())).toBeGreaterThan(0.004);
  await guest.getByRole("button", { name: "相机复位" }).click();
  // Allow subpixel WebGL rounding while requiring a substantial return toward the original frame.
  await expect.poll(async () => frameDifference(guest, initial, await canvas.screenshot())).toBeLessThan(Math.min(0.002, orbitDelta / 5));
  await guest.getByRole("button", { name: "自动旋转" }).click();
  await expect(guest.getByRole("button", { name: "自动旋转" })).toHaveAttribute("aria-pressed", "true");
  await guest.getByRole("button", { name: "自动旋转" }).click();
  await guest.getByRole("button", { name: "线框" }).click();
  await expect(guest.getByRole("button", { name: "线框" })).toHaveAttribute("aria-pressed", "true");
  expect((await canvas.screenshot()).equals(initial)).toBe(false);
  await guest.getByRole("button", { name: "线框" }).click();
  await guest.getByRole("button", { name: "全屏查看" }).click();
  await guest.getByRole("button", { name: "退出全屏" }).click();
  await guest.getByText("查看材质", { exact: true }).click();
  await expect(guest.getByText("Amber alloy", { exact: false })).toBeVisible();
  await guest.getByText("部件显隐", { exact: true }).click();
  await guest.getByRole("checkbox", { name: /Texture[_ ]plate/ }).uncheck();
  await guest.getByRole("checkbox", { name: /Texture[_ ]plate/ }).check();
  await guest.getByRole("button", { name: "热点 材质区" }).click();
  await expect(guest.getByText("装置材质取样位置")).toBeVisible();
  await guest.getByRole("combobox", { name: /^背景/ }).selectOption("stone");
  await guest.screenshot({ path: "artifacts/studio-showroom/detail.png", fullPage: true });

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await mobile.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", { value: function (this: HTMLCanvasElement, type: string, options?: unknown) {
      return type === "webgl2" ? null : Reflect.apply(get, this, [type, options]);
    } });
  });
  await mobile.goto(path);
  await mobile.getByRole("button", { name: "加载实时 3D" }).click();
  await expect(mobile.getByText(/无法使用 WebGL 2/)).toBeVisible();
  await expect(mobile.getByRole("img", { name: "展品静态预览" })).toBeVisible();
  expect(await mobile.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await mobile.screenshot({ path: "artifacts/studio-showroom/mobile-fallback.png", fullPage: true });
  await guest.route(`**/api/v1/assets/${model}`, (route) => route.abort());
  await guest.reload();
  await guest.getByRole("button", { name: "加载实时 3D" }).click();
  await expect(guest.getByText(/模型加载失败/)).toBeVisible();
  await expect(guest.getByRole("img", { name: "展品静态预览" })).toBeVisible();
  await guest.unroute(`**/api/v1/assets/${model}`);

  await transition(page, slug, "隐藏");
  expect((await request.get(path)).status()).toBe(404);
  expect((await page.request.get(download)).status()).toBe(404);
  await page.getByRole("row").filter({ hasText: slug }).getByRole("button", { name: "编辑" }).click();
  await dialog.getByLabel("默认背景").selectOption("ink");
  await dialog.getByLabel("默认环境光").selectOption("soft");
  await dialog.getByLabel("相机水平角").fill("65");
  await dialog.getByLabel("允许授权账号下载原始工程").uncheck();
  await dialog.getByRole("button", { name: "保存配置" }).click();
  await expect(dialog).toHaveCount(0);
  await transition(page, slug, "发布");
  await guest.goto(path);
  await guest.getByRole("button", { name: "加载实时 3D" }).click();
  await expect(guest.getByRole("combobox", { name: /^背景/ })).toHaveValue("ink", { timeout: 20_000 });
  await expect(guest.getByLabel("环境光")).toHaveValue("soft");
  expect((await page.request.get(download)).status()).toBe(404);
});
