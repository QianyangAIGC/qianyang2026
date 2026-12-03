import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import type { AssetRow } from "../../src/features/assets/contracts";

const base = new URL(process.env.STUDIO_VERIFY_BASE_URL ?? "http://127.0.0.1:3000").origin;
const origin = { Origin: base };
const api = "/api/v1/admin/assets";
const username = process.env.STUDIO_E2E_ADMIN_USERNAME;
const password = process.env.STUDIO_E2E_ADMIN_PASSWORD;

async function login(page: Page) {
  if (!username || !password) throw new Error("Temporary Studio test account is required");
  await page.goto("/admin/login");
  await page.getByLabel("用户名").fill(username);
  await page.getByLabel("密码").fill(password);
  await page.getByRole("button", { name: "登录后台" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await page.getByRole("link", { name: "素材资源库", exact: true }).click();
  await expect(page.getByRole("heading", { name: "素材资源库" })).toBeVisible();
}

function wavFixture() {
  const payloadSize = 9 * 1024 * 1024;
  const body = Buffer.alloc(payloadSize + 44);
  body.write("RIFF", 0); body.writeUInt32LE(payloadSize + 36, 4);
  body.write("WAVEfmt ", 8); body.writeUInt32LE(16, 16);
  body.writeUInt16LE(1, 20); body.writeUInt16LE(1, 22);
  body.writeUInt32LE(48000, 24); body.writeUInt32LE(96000, 28);
  body.writeUInt16LE(2, 32); body.writeUInt16LE(16, 34);
  body.write("data", 36); body.writeUInt32LE(payloadSize, 40);
  return body;
}

test.setTimeout(90_000);

test("uploads real media, retries, reloads, shares explicitly and protects references", async ({ page, request }) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  const suffix = randomUUID().slice(0, 8);
  const imageName = `cover-${suffix}.webp`;
  const modelName = `mesh-${suffix}.glb`;
  const videoName = `motion-${suffix}.webm`;
  const documentName = `readme-${suffix}.txt`;
  const audioName = `audio-${suffix}.wav`;
  const documentBytes = Buffer.from("企业内部测试文档\n企业素材验收。\n");
  const image = readFileSync("public/design-preview/limestone-detail.webp");
  const video = readFileSync("tests/fixtures/assets/color-bars.webm");
  const audio = wavFixture();
  await login(page);
  let failSecond = true;
  let firstPartPosts = 0;
  await page.route(/\/parts\/\d+$/, async (route) => {
    if (route.request().url().endsWith("/parts/2") && failSecond) {
      failSecond = false;
      await route.fulfill({ status: 503, json: { error: { message: "验收：模拟第二个分片中断。" } } });
    } else {
      if (route.request().postDataBuffer()?.length === 8 * 1024 * 1024) firstPartPosts++;
      await route.continue();
    }
  });
  await expect(page.getByLabel("选择待上传素材")).toBeEnabled();
  await page.getByLabel("选择待上传素材").setInputFiles([
    { name: imageName, mimeType: "image/webp", buffer: image },
    { name: videoName, mimeType: "video/webm", buffer: video },
    { name: modelName, mimeType: "model/gltf-binary", buffer: readFileSync("public/models/verification.glb") },
    { name: documentName, mimeType: "text/plain", buffer: documentBytes },
    { name: audioName, mimeType: "audio/wav", buffer: audio },
  ]);
  await page.getByRole("button", { name: "开始上传" }).click();
  const audioQueue = page.getByRole("listitem").filter({ hasText: audioName });
  await expect(audioQueue).toContainText("模拟第二个分片中断", { timeout: 35_000 });
  await audioQueue.getByRole("button", { name: "重试" }).click();
  await expect(audioQueue).toContainText("上传完成", { timeout: 35_000 });
  expect(firstPartPosts).toBe(1);
  await expect(page.getByRole("row").filter({ hasText: audioName })).toBeVisible();
  await page.screenshot({ path: "artifacts/studio-assets/library.png", fullPage: true, style: "nextjs-portal { display: none; }" });
  await page.getByRole("button", { name: "退出登录" }).click();
  await expect(page).toHaveURL(/\/admin\/login$/);
  await login(page);
  const result = await page.request.get(`${api}?q=${suffix}`);
  expect(result.ok()).toBe(true);
  const rows = (await result.json()).data.rows as AssetRow[];
  expect(rows).toHaveLength(5);
  expect(rows.every((asset) => asset.visibility === "private")).toBe(true);
  expect(rows.map((asset) => asset.kind).sort()).toEqual(["audio", "document", "image", "model", "video"]);
  const cover = rows.find((asset) => asset.fileName === imageName)!;
  const note = rows.find((asset) => asset.fileName === documentName)!;
  const movie = rows.find((asset) => asset.fileName === videoName)!;
  const dialog = page.getByRole("dialog");
  const row = page.getByRole("row").filter({ hasText: imageName });
  await row.getByRole("button", { name: "预览与引用" }).click();
  await expect.poll(() => dialog.getByRole("img", { name: imageName }).evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  await page.keyboard.press("Escape");
  await page.getByRole("row").filter({ hasText: modelName }).getByRole("button", { name: "预览与引用" }).click();
  await dialog.getByRole("button", { name: "加载 / 重试 GLB" }).click();
  await expect(dialog.getByRole("status").filter({ hasText: "GLB 已加载并渲染" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("row").filter({ hasText: videoName }).getByRole("button", { name: "预览与引用" }).click();
  await expect.poll(() => dialog.locator("video").evaluate((video: HTMLVideoElement) => [video.videoWidth, video.videoHeight])).toEqual([64, 48]);
  await page.keyboard.press("Escape");
  expect((await request.get(`/api/v1/assets/${cover.id}`)).status()).toBe(404);
  expect((await request.get(`${api}/${cover.id}/file`)).status()).toBe(401);
  const download = await page.request.get(`${api}/${note.id}/file?download=1`);
  expect(download.headers()["content-disposition"]).toContain("attachment");
  expect(await download.body()).toEqual(documentBytes);
  const range = await page.request.get(`${api}/${movie.id}/file`, { headers: { Range: "bytes=0-31" } });
  expect(range.status()).toBe(206);
  expect(await range.body()).toEqual(video.subarray(0, 32));
  await row.getByRole("button", { name: "编辑" }).click();
  await dialog.getByLabel("素材名称").fill(`年度展厅样图 ${suffix}`);
  await dialog.getByLabel("分类", { exact: true }).fill("展厅");
  await dialog.getByLabel("标签").fill("品牌，封面");
  await dialog.getByLabel("访问权限").selectOption("public");
  await dialog.getByRole("button", { name: "保存素材" }).click();
  await expect(row).toContainText("展厅");
  expect(await (await request.get(`/api/v1/assets/${cover.id}`)).body()).toEqual(image);
  const filtered = await page.request.get(`${api}?category=%E5%B1%95%E5%8E%85&tag=%E5%B0%81%E9%9D%A2&kind=image`);
  expect((await filtered.json()).data.rows).toEqual([expect.objectContaining({ id: cover.id, tags: ["品牌", "封面"] })]);

  const invalidBytes = Buffer.from("This is not a PNG");
  const badUpload = await page.request.post(api, { headers: origin, data: {
    fileName: "invalid.png", size: invalidBytes.length, uploadToken: randomUUID(),
  } });
  expect(badUpload.status()).toBe(201);
  const { data: { id: invalidId } } = await badUpload.json();
  expect((await page.request.put(`${api}/${invalidId}/parts/1`, {
    headers: { ...origin, "Content-Type": "application/octet-stream" }, data: invalidBytes,
  })).status()).toBe(200);
  expect((await page.request.post(`${api}/${invalidId}/complete`, { headers: origin })).status()).toBe(422);
  expect((await page.request.get(`${api}/${invalidId}/file`)).status()).toBe(404);
  await page.setViewportSize({ width: 360, height: 800 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  await page.screenshot({ path: "artifacts/studio-assets/mobile.png", fullPage: true, style: "nextjs-portal { display: none; }" });
  await page.setViewportSize({ width: 1440, height: 960 });

  await page.getByRole("link", { name: "作品管理", exact: true }).click();
  await page.getByRole("button", { name: "新建作品" }).click();
  await dialog.getByLabel("作品名称").fill("素材引用验收");
  await dialog.getByLabel("链接标识").fill(`asset-linked-${suffix}`);
  await dialog.getByText("筛选已有素材", { exact: true }).click();
  await dialog.getByLabel("搜索素材").fill(`年度展厅样图 ${suffix}`);
  await dialog.getByRole("button", { name: "查找素材" }).click();
  await dialog.getByLabel("选择封面素材").selectOption({ label: `年度展厅样图 ${suffix} · 公开` });
  await dialog.getByRole("button", { name: "保存作品" }).click();
  await expect(page.getByRole("status").filter({ hasText: "作品草稿已创建" })).toBeVisible();
  const references = await page.request.get(`${api}/${cover.id}`);
  expect((await references.json()).data).toEqual([expect.objectContaining({ module: "作品封面" })]);
  expect((await page.request.delete(`${api}/${cover.id}`, { headers: origin })).status()).toBe(409);
  expect((await page.request.delete(`${api}/${note.id}`, { headers: origin })).status()).toBe(200);
  expect((await page.request.get(`${api}/${note.id}/file`)).status()).toBe(404);
});

test("iframe markup is normalized, rendered with sandbox and supports link fallback", async ({ page }) => {
  await page.route("https://www.youtube-nocookie.com/**", (route) => route.fulfill({ body: "allowed player fixture" }));
  await login(page);
  await page.getByRole("button", { name: "嵌入与视频链接" }).click();
  await page.getByLabel("配置名称").fill("影视展示链接");
  await page.getByLabel("分享代码或网址").fill('<iframe src="https://www.youtube.com/embed/M7lc1UVf-VE?start=12&autoplay=1"></iframe>');
  await page.getByRole("button", { name: "解析预览" }).click();
  const dialog = page.getByRole("dialog");
  const iframe = dialog.locator("iframe");
  await expect(iframe).toHaveAttribute("src", "https://www.youtube-nocookie.com/embed/M7lc1UVf-VE?start=12");
  await expect(iframe).toHaveAttribute("sandbox", "allow-scripts allow-same-origin allow-presentation");
  await expect(dialog.getByRole("link", { name: /在外部打开/ })).toHaveAttribute("href", "https://www.youtube.com/watch?v=M7lc1UVf-VE");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "保存嵌入" }).click();
  await expect(page.getByText("嵌入配置已保存。")).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "嵌入与视频链接" }).click();
  await expect(page.getByRole("heading", { name: "影视展示链接" })).toBeVisible();
  const parse = (value: string, mode = "iframe") => page.request.post("/api/v1/admin/embeds/parse", { headers: origin, data: { mode, input: value } });
  expect((await parse('<iframe srcdoc="任意 HTML" src="https://www.youtube.com/embed/M7lc1UVf-VE"></iframe>')).status()).toBe(422);
  expect((await parse("javascript:alert(1)")).status()).toBe(422);
  const unknown = await parse('<iframe src="https://example.com/portfolio"></iframe>');
  expect((await unknown.json()).data).toMatchObject({ mode: "link", sourceUrl: "https://example.com/portfolio" });
  const sketchfab = await parse("https://sketchfab.com/models/0123456789abcdef0123456789abcdef/embed?autostart=1");
  expect((await sketchfab.json()).data.sourceUrl).toMatch(/autostart=0$/);
  const bilibili = await parse('<iframe src="//player.bilibili.com/player.html?bvid=BV1xx411c7mD&autoplay=1"></iframe>');
  expect((await bilibili.json()).data.sourceUrl).toMatch(/bvid=BV1xx411c7mD&autoplay=0$/);
  const directVideo = await parse("https://cdn.example.com/brand-reel.mp4", "video");
  expect((await directVideo.json()).data).toMatchObject({ mode: "video", sourceUrl: "https://cdn.example.com/brand-reel.mp4" });
  const externalPlayer = await parse("https://www.youtube.com/watch?v=M7lc1UVf-VE", "link");
  expect((await externalPlayer.json()).data).toMatchObject({ mode: "link", sourceUrl: "https://www.youtube.com/watch?v=M7lc1UVf-VE" });
});
