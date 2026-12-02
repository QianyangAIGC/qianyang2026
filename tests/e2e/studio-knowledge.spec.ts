import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test, type APIRequestContext } from "@playwright/test";

const headers = { Origin: new URL(process.env.STUDIO_VERIFY_BASE_URL ?? "http://127.0.0.1:3000").origin };
const api = "/api/v1/admin/knowledge";
test.setTimeout(95_000);
test.use({ actionTimeout: 8000 });

async function upload(request: APIRequestContext, name: string, bytes: Buffer) {
  const created = await request.post("/api/v1/admin/assets", { headers, data: { uploadToken: randomUUID(), fileName: name, size: bytes.length } });
  expect(created.status(), await created.text()).toBe(201);
  const { data: { id } } = await created.json();
  const url = `/api/v1/admin/assets/${id}`;
  expect((await request.put(`${url}/parts/1`, { headers: { ...headers, "Content-Type": "application/octet-stream" }, data: bytes })).ok()).toBe(true);
  expect((await request.post(`${url}/complete`, { headers })).ok()).toBe(true);
  return id as string;
}

test("uploads and indexes four formats, enforces scope and withdraws disabled and deleted knowledge", async ({ page, request }) => {
  expect((await request.get(api)).status()).toBe(401);
  expect((await request.post(`${api}/search`, { headers, data: { query: "private", scope: "internal" } })).status()).toBe(401);
  const { STUDIO_E2E_ADMIN_USERNAME: username, STUDIO_E2E_ADMIN_PASSWORD: password } = process.env;
  if (!username || !password) throw new Error("Temporary admin credentials required");
  await page.goto("/admin/login");
  await page.getByLabel("用户名").fill(username);
  await page.getByLabel("密码").fill(password);
  await page.getByRole("button", { name: "登录后台" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/knowledge");
  await expect(page.getByRole("table", { name: "知识库列表" }).getByRole("row")).toHaveCount(9);

  const suffix = randomUUID().slice(0, 8);
  await page.getByRole("button", { name: "新建知识库" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("知识库名称").fill("公开验收资料");
  await dialog.getByLabel("知识库标识").fill(`public-${suffix}`);
  await dialog.getByLabel("访问级别").selectOption("public");
  await dialog.getByRole("button", { name: "保存", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const data = (await (await page.request.get(api)).json()).data;
  const pub = data.bases.find((base: { key: string }) => base.key === `public-${suffix}`).id as string;
  const employee = data.accounts.find((account: { name: string }) => account.name === "验收管理员").id as string;
  const internalBase = await page.request.post(api, { headers, data: {
    title: "授权内部验收", key: `internal-${suffix}`, visibility: "private", enabled: true, userIds: [employee],
  } });
  expect(internalBase.status()).toBe(201);
  const privateBaseId = (await internalBase.json()).data.id as string;
  await page.getByRole("button", { name: "刷新进度" }).click();

  const publicFile = `public-${suffix}.txt`;
  await page.getByText("上传私有原件", { exact: true }).click();
  await expect(page.getByLabel("选择待上传文档")).toBeEnabled();
  await page.getByLabel("选择待上传文档").setInputFiles({
    name: publicFile, mimeType: "text/plain", buffer: Buffer.from("交付周期为七个工作日。OldAstrum 只出现在这个验收版本。"),
  });
  await page.getByRole("button", { name: "开始上传" }).click();
  await expect(page.getByText("上传完成 · 私有")).toBeVisible();
  await page.getByRole("button", { name: "新建知识文档" }).click();
  await dialog.getByLabel("文档名称").fill("公开交付周期");
  await dialog.getByLabel("所属知识库").selectOption(pub);
  await dialog.getByLabel("选择知识文档原件").selectOption({ label: `${publicFile} · 私有` });
  await dialog.getByLabel("我确认本版本内容已获公开引用授权").check();
  await dialog.getByRole("button", { name: "保存", exact: true }).click();
  const publicRow = page.getByRole("row").filter({ hasText: "公开交付周期" });
  await expect(publicRow).toContainText("已索引", { timeout: 20_000 });

  async function makeDocument(options: { name: string; data: Buffer; title: string; baseId: string; publicAuthorized?: boolean }) {
    const sourceAssetId = await upload(page.request, options.name, options.data);
    const created = await page.request.post(`${api}/documents`, { headers, data: {
      title: options.title, baseId: options.baseId, sourceAssetId, enabled: true, publicAuthorized: options.publicAuthorized ?? false,
    } });
    expect(created.status(), await created.text()).toBe(201);
    return { sourceAssetId, id: (await created.json()).data.id as string };
  }
  const pdf = await makeDocument({ name: "delivery-fixture.pdf", data: readFileSync("tests/fixtures/knowledge/delivery-fixture.pdf"),
    title: "PDF 交付资料", baseId: pub, publicAuthorized: true });
  await makeDocument({ name: "production-fixture.docx", data: readFileSync("tests/fixtures/knowledge/production-fixture.docx"),
    title: "DOCX 制作资料", baseId: pub, publicAuthorized: true });
  const privateFile = await makeDocument({ name: "private-source.md", data: Buffer.from("# 内部验收\nNebulaOnly 保留给明确授权的企业账号。"),
    title: "内部验收规范", baseId: privateBaseId });
  await makeDocument({ name: "invalid-fixture.txt", data: Buffer.from("!!!"), title: "空文字测试", baseId: pub, publicAuthorized: true });
  await page.getByRole("button", { name: "刷新进度" }).click();
  await expect(page.getByRole("row").filter({ hasText: "内部验收规范" })).toContainText("已索引", { timeout: 20_000 });
  await expect(page.getByRole("row").filter({ hasText: "空文字测试" })).toContainText("处理失败", { timeout: 20_000 });
  const search = async (query: string, scope: "public" | "internal" = "public") => {
    const result = await page.request.post(`${api}/search`, { headers, data: { query, scope } });
    expect(result.ok(), await result.text()).toBe(true);
    return (await result.json()).data as { fileName: string; excerpt: string; page: number | null; version: number }[];
  };
  expect((await search("交付周期"))[0].excerpt).toContain("七个工作日");
  expect((await search("PdfOrbit"))[0]).toMatchObject({ fileName: "delivery-fixture.pdf", page: 1 });
  expect((await search("WordRise"))[0].fileName).toBe("production-fixture.docx");
  expect(await search("RemovedDraftWord")).toEqual([]);
  expect(await search("NebulaOnly")).toEqual([]);
  expect((await search("NebulaOnly", "internal"))[0].fileName).toBe("private-source.md");
  expect((await request.get(`/api/v1/assets/${privateFile.sourceAssetId}`)).status()).toBe(404);
  expect((await page.request.patch(`/api/v1/admin/assets/${pdf.sourceAssetId}`, { headers, data: {
    name: "delivery-fixture.pdf", visibility: "public", category: null, tags: [],
  } })).status()).toBe(409);
  expect((await request.get(`${api}/documents/${pdf.id}/source?version=1`)).status()).toBe(401);
  expect((await page.request.get(`${api}/documents/${pdf.id}/source?version=1`)).headers()["content-disposition"]).toMatch(/^attachment/);

  async function confirm(title: string, action: string) {
    await page.getByRole("row").filter({ hasText: title }).getByRole("button", { name: action, exact: true }).click();
    await dialog.getByRole("button", { name: action === "删除" ? "确认删除" : "确认", exact: true }).click();
    await expect(dialog).toHaveCount(0);
  }
  await confirm("空文字测试", "重试");
  await expect(page.getByRole("row").filter({ hasText: "空文字测试" })).toContainText("处理失败", { timeout: 15_000 });
  await confirm("公开交付周期", "停用");
  expect(await search("OldAstrum")).toEqual([]);
  await confirm("公开交付周期", "启用");
  await expect(publicRow).toContainText("已索引", { timeout: 15_000 });
  const updatedName = `new-${suffix}.txt`;
  await upload(page.request, updatedName, Buffer.from("NewAstrum 更新后的标准为八个工作日。"));
  await publicRow.getByRole("button", { name: "更新文档" }).click();
  await dialog.getByLabel("选择知识文档原件").selectOption({ label: `${updatedName} · 私有` });
  await dialog.getByLabel("我确认本版本内容已获公开引用授权").check();
  await dialog.getByRole("button", { name: "保存", exact: true }).click();
  await expect(publicRow).toContainText("可检索版本 2", { timeout: 15_000 });
  expect((await search("NewAstrum"))[0]).toMatchObject({ version: 2, fileName: updatedName });
  expect(await search("OldAstrum")).toEqual([]);
  await publicRow.getByRole("button", { name: "版本记录" }).click();
  await expect(dialog.getByText(/^版本 2/)).toBeVisible();
  await expect(dialog.getByText(/^版本 1/)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await page.getByLabel("查找内容").fill("NewAstrum");
  await page.getByRole("button", { name: "检索", exact: true }).click();
  await expect(page.getByRole("list", { name: "检索引用" })).toContainText("八个工作日");
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({ path: "artifacts/studio-knowledge/library.png", fullPage: true });
  await confirm("公开交付周期", "删除");
  expect(await search("NewAstrum")).toEqual([]);
  await expect(publicRow).toHaveCount(0, { timeout: 15_000 });
});
