import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { AssetRow } from "../../src/features/assets/contracts";
import type { CategoryRow } from "../../src/features/admin/contracts";

const origin = new URL(process.env.STUDIO_VERIFY_BASE_URL ?? "http://127.0.0.1:3000").origin;
const headers = { Origin: origin };

test.setTimeout(110_000);

test("publishes a real film project with ordered blocks and revokes anonymous access when hidden", async ({ page, request }) => {
  const username = process.env.STUDIO_E2E_ADMIN_USERNAME;
  const password = process.env.STUDIO_E2E_ADMIN_PASSWORD;
  if (!username || !password) throw new Error("Provide temporary Studio E2E credentials");
  const suffix = randomUUID().slice(0, 8);
  const slug = `film-case-${suffix}`;
  const categorySlug = `film-campaign-${suffix}`;
  const categoryName = `影像首发 ${suffix}`;
  const title = "借光而行 · 品牌影片";
  const detail = `/projects/${slug}`;
  const api = `/api/v1/projects/${slug}`;
  const assetsPath = "/api/v1/admin/assets";

  expect((await request.get("/api/v1/admin/categories")).status()).toBe(401);
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.route("https://www.youtube-nocookie.com/**", (route) => route.fulfill({ body: "Third-party player fixture" }));
  await page.goto("/admin/login");
  await page.getByLabel("用户名").fill(username);
  await page.getByLabel("密码").fill(password);
  await page.getByRole("button", { name: "登录后台" }).click();
  await expect(page).toHaveURL(/\/admin$/);

  await page.getByRole("link", { name: "作品分类", exact: true }).click();
  const categoryRows = page.getByRole("table", { name: "作品分类列表" });
  await expect(categoryRows.getByText("品牌TVC", { exact: true })).toBeVisible();
  await expect(categoryRows.getByText("AI技术解决方案", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "新建分类" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("分类名称").fill(`临时标签 ${suffix}`);
  await dialog.getByLabel("链接标识").fill(categorySlug);
  await dialog.getByLabel("排序").fill("1");
  await dialog.getByLabel("分类图标").selectOption({ label: "影视" });
  await dialog.getByRole("button", { name: "保存分类" }).click();
  const categoryRow = categoryRows.getByRole("row").filter({ hasText: categorySlug });
  await categoryRow.getByRole("button", { name: "编辑", exact: true }).click();
  await dialog.getByLabel("分类名称").fill(categoryName);
  await dialog.getByLabel("排序").fill("2");
  await dialog.getByRole("button", { name: "保存分类" }).click();
  await expect(categoryRow).toContainText(categoryName);
  const { data: categories } = await (await page.request.get("/api/v1/admin/categories")).json() as { data: CategoryRow[] };
  const selectedCategory = categories.find((item) => item.slug === categorySlug);
  expect(selectedCategory).toMatchObject({ slug: categorySlug, position: 2, iconKey: "film" });
  expect(categories.map((item) => item.position)).toEqual(categories.map((item) => item.position).sort((a, b) => a - b));

  await page.getByRole("link", { name: "素材资源库", exact: true }).click();
  const image = readFileSync("public/design-preview/limestone-detail.webp");
  const coverName = `hero-${suffix}.webp`;
  const galleryName = `gallery-${suffix}.webp`;
  const modelName = `model-${suffix}.glb`;
  await expect(page.getByLabel("选择待上传素材")).toBeEnabled();
  await page.getByLabel("选择待上传素材").setInputFiles([
    { name: coverName, mimeType: "image/webp", buffer: image },
    { name: galleryName, mimeType: "image/webp", buffer: image },
    { name: modelName, mimeType: "model/gltf-binary", buffer: readFileSync("public/models/verification.glb") },
  ]);
  await page.getByRole("button", { name: "开始上传" }).click();
  await expect(page.getByRole("row").filter({ hasText: modelName })).toBeVisible({ timeout: 30_000 });
  const { data: { rows: assets } } = await (await page.request.get(`${assetsPath}?q=${suffix}`)).json() as { data: { rows: AssetRow[] } };
  expect(assets).toHaveLength(3);
  for (const asset of assets) {
    expect((await page.request.patch(`${assetsPath}/${asset.id}`, { headers, data: {
      name: asset.name, category: "项目验收", tags: [], visibility: "public",
    } })).status()).toBe(200);
  }

  await page.getByRole("link", { name: "作品管理", exact: true }).click();
  await page.getByRole("button", { name: "新建作品" }).click();
  await dialog.getByLabel("作品名称").fill(title);
  await dialog.getByLabel("英文名称").fill("Walk with Light");
  await dialog.getByLabel("链接标识").fill(slug);
  await dialog.getByLabel("作品简介").fill("品牌影像制作与实时场景的商业项目。");
  await dialog.getByLabel("客户名称", { exact: true }).fill("内部客户名称");
  await dialog.getByLabel("制作日期").fill("2026-11-20");
  await dialog.getByLabel("制作工具").fill("Unreal Engine，DaVinci Resolve");
  await dialog.getByLabel("项目角色").fill("创意与制作");
  await dialog.getByLabel("技术标签").fill("实时引擎，品牌影片");
  await dialog.getByLabel("首页精选").check();
  await dialog.getByLabel(categoryName, { exact: true }).check();
  await dialog.getByLabel("选择封面素材").selectOption({ label: `${coverName} · 公开` });

  async function add(kind: string) {
    await dialog.getByLabel("区块类型").selectOption(kind);
    await dialog.getByRole("button", { name: "添加区块" }).click();
    return dialog.locator(`li[data-kind="${kind}"]`).last();
  }

  const rich = await add("rich_text");
  await rich.getByRole("textbox", { name: "富文本内容" }).fill("灯光预演贯穿整个项目。");
  const embed = await add("video_embed");
  await embed.getByLabel("视频标题").fill("首发影片");
  await embed.getByLabel("视频链接或 iframe").fill('<iframe src="https://www.youtube.com/embed/M7lc1UVf-VE?start=3&autoplay=1"></iframe>');
  await embed.getByRole("button", { name: "校验并预览嵌入" }).click();
  await expect(embed.getByRole("status")).toHaveText("嵌入已校验。");
  const gallery = await add("gallery");
  await gallery.getByLabel("选择图集图片 1").selectOption({ label: `${galleryName} · 公开` });
  await gallery.getByLabel("图集说明").fill("项目场景图集");
  const model = await add("model_3d");
  await model.getByLabel("选择模型素材").selectOption({ label: `${modelName} · 公开` });
  const specs = await add("specification");
  await specs.getByLabel("参数名称 1").fill("画幅");
  await specs.getByLabel("参数值 1").fill("2.39:1");
  for (const compact of [gallery, model, specs]) await compact.getByRole("button", { name: "折叠" }).click();
  await specs.getByTitle("拖动排序").dragTo(gallery.getByTitle("拖动排序"));
  await expect(dialog.locator("ol[aria-label='作品区块'] > li").nth(2)).toHaveAttribute("data-kind", "specification");
  await expect(specs.getByRole("button", { name: "展开" })).toBeVisible();
  await specs.getByRole("button", { name: "复制" }).click();
  await dialog.locator("li[data-kind='specification']").last().getByRole("button", { name: "移除区块" }).click();
  await dialog.getByRole("button", { name: "打开实时预览" }).click();
  const preview = dialog.getByRole("region", { name: "实时预览" });
  await expect(preview.getByText("灯光预演贯穿整个项目。")).toBeVisible();
  await expect(preview.locator("iframe")).toHaveAttribute("src", "https://www.youtube-nocookie.com/embed/M7lc1UVf-VE?start=3");
  await page.screenshot({ path: "artifacts/studio-project-cms/editor.png" });
  await dialog.getByRole("button", { name: "保存作品" }).click();
  await expect(page.getByRole("status").filter({ hasText: "作品草稿已创建" })).toBeVisible();
  expect((await request.get(api)).status()).toBe(404);

  const row = page.getByRole("row").filter({ hasText: slug });
  await row.getByRole("button", { name: "发布", exact: true }).click();
  await dialog.getByRole("button", { name: "确认", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("公开展示授权");
  await dialog.getByRole("button", { name: "取消" }).click();
  await row.getByRole("button", { name: "编辑", exact: true }).click();
  await dialog.getByLabel("作品已获公开展示授权").check();
  await expect(dialog.getByLabel("参数值 1")).toHaveValue("2.39:1");
  await dialog.getByRole("button", { name: "保存作品" }).click();
  await expect(page.getByRole("status").filter({ hasText: "作品已保存" })).toBeVisible();
  await row.getByRole("button", { name: "发布", exact: true }).click();
  await dialog.getByRole("button", { name: "确认", exact: true }).click();
  await expect(row).toContainText("已发布");

  const response = await request.get(api);
  expect(response.status()).toBe(200);
  const { data: published } = await response.json();
  expect(published.customerName).toBeNull();
  expect(published.featured).toBe(true);
  expect(published.blocks.map((block: { kind: string }) => block.kind)).toEqual(["rich_text", "video_embed", "specification", "gallery", "model_3d"]);
  expect(published.categories).toEqual([{ slug: categorySlug, name: categoryName }]);
  const galleryId = assets.find((asset) => asset.fileName === galleryName)?.id;
  expect((await page.request.delete(`${assetsPath}/${galleryId}`, { headers })).status()).toBe(409);
  expect((await page.request.delete(`/api/v1/admin/categories/${selectedCategory!.id}`, { headers })).status()).toBe(409);
  const publicPage = await page.context().newPage();
  await publicPage.goto("/");
  const featured = publicPage.getByRole("region", { name: "精选商业作品" });
  await expect(featured.getByRole("link", { name: /借光而行/ })).toBeVisible();
  await featured.screenshot({ path: "artifacts/studio-project-cms/featured.png" });
  await publicPage.goto(`/projects?category=${categorySlug}`);
  await publicPage.getByLabel("作品关键词").fill("实时引擎");
  await publicPage.getByRole("search").getByRole("button", { name: "搜索", exact: true }).click();
  await expect(publicPage).toHaveURL(/q=/);
  await publicPage.getByRole("link", { name: /借光而行/ }).click();
  await expect(publicPage).toHaveURL(new RegExp(`${detail}$`));
  await expect(publicPage.getByRole("heading", { name: title })).toBeVisible();
  await expect(publicPage.getByText("2.39:1")).toBeVisible();
  await expect(publicPage.getByText("内部客户名称")).toHaveCount(0);
  await expect(publicPage.getByRole("img", { name: "项目场景图集 · 1" })).toBeVisible();
  await publicPage.getByRole("button", { name: "加载 / 重试 3D 模型" }).click();
  await expect(publicPage.getByText(/3D 模型 已加载并渲染/)).toBeVisible();
  await publicPage.screenshot({ path: "artifacts/studio-project-cms/public.png", fullPage: true });
  await row.getByRole("button", { name: "隐藏", exact: true }).click();
  await dialog.getByRole("button", { name: "确认", exact: true }).click();
  await expect(row).toContainText("已隐藏");
  expect((await request.get(api)).status()).toBe(404);
  expect((await publicPage.reload())?.status()).toBe(404);
  await publicPage.goto("/");
  await expect(publicPage.getByRole("region", { name: "精选商业作品" }).getByRole("link", { name: /借光而行/ })).toHaveCount(0);
  await row.getByRole("button", { name: "撤回为草稿" }).click();
  await dialog.getByRole("button", { name: "确认", exact: true }).click();
  await expect(row).toContainText("草稿");
});
