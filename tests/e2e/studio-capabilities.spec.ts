import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { CapabilityKind } from "../../src/features/capabilities/contracts";

const origin = new URL(process.env.STUDIO_VERIFY_BASE_URL ?? "http://127.0.0.1:3000").origin;
const headers = { Origin: origin };
const capabilities = "/api/v1/admin/capabilities";

async function upload(request: APIRequestContext, name: string, path: string) {
  const bytes = readFileSync(path);
  const created = await request.post("/api/v1/admin/assets", { headers, data: { uploadToken: randomUUID(), fileName: name, size: bytes.length } });
  expect(created.status()).toBe(201);
  const { data: { id } } = await created.json();
  const url = `/api/v1/admin/assets/${id}`;
  expect((await request.put(`${url}/parts/1`, { headers: { ...headers, "Content-Type": "application/octet-stream" }, data: bytes })).ok()).toBe(true);
  expect((await request.post(`${url}/complete`, { headers })).ok()).toBe(true);
  expect((await request.patch(url, { headers, data: { name, category: null, tags: [], visibility: "public" } })).ok()).toBe(true);
  return id as string;
}

async function status(page: Page, kind: CapabilityKind, slug: string, action: "发布" | "隐藏") {
  const row = page.getByRole("row").filter({ hasText: slug });
  await row.getByRole("button", { name: action, exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "确认", exact: true }).click();
  await expect(row).toContainText(action === "发布" ? "已发布" : "已隐藏");
  expect(new URL(page.url()).pathname).toBe(`/admin/${kind}`);
}

test.setTimeout(110_000);
test.use({ actionTimeout: 8000, launchOptions: { args: ["--enable-unsafe-swiftshader"] } });
test("publishes services and technology content and operates real lab experiences", async ({ page, request }) => {
  expect((await request.get(`${capabilities}/services`)).status()).toBe(401);
  const { STUDIO_E2E_ADMIN_USERNAME: username, STUDIO_E2E_ADMIN_PASSWORD: password } = process.env;
  if (!username || !password) throw new Error("Temporary admin credentials required");
  await page.goto("/admin/login");
  await page.getByLabel("用户名").fill(username);
  await page.getByLabel("密码").fill(password);
  await page.getByRole("button", { name: "登录后台" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  const suffix = randomUUID().slice(0, 8);
  const beforeName = `lab-before-${suffix}.webp`;
  const afterName = `lab-after-${suffix}.webp`;
  const before = await upload(page.request, beforeName, "public/design-preview/limestone-detail.webp");
  const after = await upload(page.request, afterName, "public/design-preview/limestone-light.webp");
  const model = await upload(page.request, `lab-model-${suffix}.glb`, "public/models/verification.glb");
  const created = await page.request.post("/api/v1/admin/projects", { headers, data: {
    title: `关联案例 ${suffix}`, slug: `linked-${suffix}`, coverAssetId: before, summary: "测试案例", position: 0, publicAuthorized: true,
  } });
  expect(created.status()).toBe(201);
  const { data: project } = await created.json();
  expect((await page.request.post(`/api/v1/admin/projects/${project.id}/status`, { headers, data: { action: "publish", expectedVersion: project.version } })).ok()).toBe(true);

  const serviceSlug = `studio-film-${suffix}`;
  await page.getByRole("link", { name: "企业服务", exact: true }).click();
  await expect(page.getByRole("row").filter({ hasText: "AIGC 影视制作" })).toBeVisible();
  await page.getByRole("button", { name: "新建企业服务" }).click();
  const edit = page.getByRole("dialog");
  await edit.getByLabel("内容名称").fill("品牌影像服务");
  await edit.getByLabel("链接标识").fill(serviceSlug);
  await edit.getByLabel("列表摘要").fill("制作商业影视内容");
  await edit.getByLabel("业务介绍").fill("为品牌制作经确认的商业影片。");
  await edit.getByLabel("适用场景").fill("产品发布");
  await edit.getByLabel("服务内容").fill("创意与制作");
  await edit.getByRole("textbox", { name: /^制作流程/ }).fill("视觉预演 | 校对镜头与节奏");
  await edit.getByLabel("交付形式").fill("成片与版本包");
  await edit.getByLabel("技术优势").fill("实时场景预演");
  await edit.getByLabel(`关联案例 ${suffix}`).check();
  await edit.getByLabel("选择封面素材").selectOption({ label: `${beforeName} · 公开` });
  await edit.getByLabel("区块类型").selectOption("gallery");
  await edit.getByRole("button", { name: "添加区块" }).click();
  await edit.getByLabel("选择图集图片 1").selectOption({ label: `${afterName} · 公开` });
  await edit.getByLabel("图集说明").fill("工作室图集");
  await edit.getByLabel("内容已获公开授权").check();
  await edit.getByRole("button", { name: "保存草稿" }).click();
  await expect(page.getByText("内容已保存。")).toBeVisible();
  expect((await request.get(`/api/v1/services/${serviceSlug}`)).status()).toBe(404);
  await status(page, "services", serviceSlug, "发布");
  expect((await page.request.delete(`/api/v1/admin/assets/${after}`, { headers })).status()).toBe(409);

  const techSlug = `lighting-${suffix}`;
  await page.getByRole("link", { name: "技术能力", exact: true }).click();
  await page.getByRole("button", { name: "新建技术能力" }).click();
  await edit.getByLabel("内容名称").fill("灯光与材质验收");
  await edit.getByLabel("链接标识").fill(techSlug);
  await edit.getByLabel("技术介绍").fill("使用真实材质与光线对比验证渲染效果。");
  await edit.getByLabel("区块类型").selectOption("heading");
  await edit.getByRole("button", { name: "添加区块" }).click();
  await edit.getByLabel("标题文字").fill("光照对比记录");
  await edit.getByLabel("内容已获公开授权").check();
  await edit.getByRole("button", { name: "保存草稿" }).click();
  await status(page, "technology", techSlug, "发布");

  await page.getByRole("link", { name: "互动体验", exact: true }).click();
  const compareSlug = `compare-${suffix}`;
  await page.getByRole("button", { name: "新建互动体验" }).click();
  await edit.getByLabel("内容名称").fill("石材光线对比");
  await edit.getByLabel("链接标识").fill(compareSlug);
  await edit.getByLabel("体验方式").selectOption("comparison");
  await edit.getByLabel("选择调整前图片").selectOption({ label: `${beforeName} · 公开` });
  await edit.getByLabel("选择调整后图片").selectOption({ label: `${afterName} · 公开` });
  await edit.getByLabel("内容已获公开授权").check();
  await edit.getByRole("button", { name: "保存草稿" }).click();
  await status(page, "lab", compareSlug, "发布");
  const scenarios = [
    { kind: "model", title: "交互雕塑", primaryAssetId: model, config: { kind: "model" } },
    { kind: "workflow", title: "摄影流程", config: { kind: "workflow", steps: [{ title: "设计镜头", detail: "制作预演" }, { title: "审阅镜头", detail: "调整节奏" }] } },
    { kind: "ai_workflow", title: "影像生成流程图", config: { kind: "ai_workflow", steps: [{ title: "样本准备", detail: "静态演示资料" }] } },
    { kind: "parameters", title: "曝光控制", primaryAssetId: before, config: { kind: "parameters", initial: 0 } },
    { kind: "embed", title: "已授权工具展示", config: { kind: "embed", authorized: true, source: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" } },
    { kind: "live_ai", title: "镜头构思", config: { kind: "live_ai" } },
  ];
  for (const scenario of scenarios) {
    const add = await page.request.post(`${capabilities}/lab`, { headers, data: {
      title: scenario.title, slug: `${scenario.kind.replace("_", "-")}-${suffix}`, summary: "", position: 10,
      coverAssetId: null, publicAuthorized: true, primaryAssetId: scenario.primaryAssetId ?? null,
      secondaryAssetId: null, technologyModuleId: null, config: scenario.config,
    } });
    expect(add.status()).toBe(201);
    const { data } = await add.json();
    expect((await page.request.patch(`${capabilities}/lab/${data.id}`, { headers, data: { action: "publish", expectedVersion: data.version } })).ok()).toBe(true);
  }

  const publicPage = await page.context().newPage();
  await publicPage.setViewportSize({ width: 1440, height: 1000 });
  await publicPage.route("https://www.youtube-nocookie.com/**", (route) => route.fulfill({ body: "Embed transport fixture" }));
  await publicPage.goto("/services");
  await publicPage.getByRole("link", { name: /品牌影像服务/ }).click();
  await expect(publicPage.getByRole("heading", { name: "品牌影像服务", exact: true })).toBeVisible();
  await expect(publicPage.getByText("成片与版本包")).toBeVisible();
  await expect(publicPage.getByRole("link", { name: /关联案例/ })).toHaveAttribute("href", `/projects/linked-${suffix}`);
  await expect(publicPage.getByRole("img", { name: "工作室图集 · 1" })).toBeVisible();
  await publicPage.screenshot({ path: "artifacts/studio-capabilities/service.png", fullPage: true });
  await publicPage.goto("/technology");
  await expect(publicPage.getByRole("heading", { name: "光照对比记录" })).toBeVisible();
  await publicPage.screenshot({ path: "artifacts/studio-capabilities/technology.png", fullPage: true });
  await publicPage.goto("/lab");
  const slider = publicPage.getByRole("slider", { name: /前后对比位置/ });
  await expect(slider).toBeVisible();
  await slider.press("ArrowRight");
  await expect(slider).toHaveValue("51");
  await expect(publicPage.getByRole("img", { name: "调整前", exact: true })).toHaveCSS("clip-path", /49%/);
  await publicPage.getByRole("button", { name: "加载 / 重试 体验模型" }).click();
  await expect(publicPage.getByText(/体验模型 已加载并渲染/)).toBeVisible();
  const workflow = publicPage.locator("article").filter({ has: publicPage.getByRole("heading", { name: "摄影流程", exact: true }) });
  await workflow.getByRole("button", { name: "下一步" }).click();
  await expect(workflow.getByText("审阅镜头", { exact: true })).toBeVisible();
  await publicPage.getByRole("slider", { name: /曝光补偿/ }).press("ArrowRight");
  await expect(publicPage.getByRole("img", { name: "曝光调整预览" })).not.toHaveCSS("filter", "brightness(1)");
  await expect(publicPage.locator("iframe[title='已授权工具展示']")).toHaveAttribute("sandbox", /allow-scripts/);
  await expect(publicPage.getByText("实时 AI 生成暂未开放。")).toBeVisible();
  expect((await request.post(`/api/v1/lab/live-ai-${suffix}/generate`, { headers, data: { brief: "用于测试的企业影片镜头构思。" } })).status()).toBe(503);
  await publicPage.setViewportSize({ width: 390, height: 844 });
  expect(await publicPage.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await publicPage.screenshot({ path: "artifacts/studio-capabilities/lab-mobile.png", fullPage: true });

  await status(page, "lab", compareSlug, "隐藏");
  await publicPage.reload();
  await expect(publicPage.getByRole("heading", { name: "石材光线对比" })).toHaveCount(0);
  await page.goto("/admin/services");
  await status(page, "services", serviceSlug, "隐藏");
  expect((await request.get(`/api/v1/services/${serviceSlug}`)).status()).toBe(404);
  expect((await request.get(`/services/${serviceSlug}`)).status()).toBe(404);
});
