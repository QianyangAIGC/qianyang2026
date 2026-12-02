import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { AssetRow } from "../../src/features/assets/contracts";

const origin = new URL(process.env.STUDIO_VERIFY_BASE_URL ?? "http://127.0.0.1:3000").origin;

test("publishes a visitor mode and brand revisions and follows up a confirmed inquiry", async ({ browser, page, request }) => {
  test.setTimeout(100_000);
  const { STUDIO_E2E_ADMIN_USERNAME: username, STUDIO_E2E_ADMIN_PASSWORD: password } = process.env;
  if (!username || !password) throw new Error("Temporary admin credentials required");
  const guest = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const suffix = randomUUID().slice(0, 8);
  const organization = `品牌项目验收 ${suffix}`;
  const title = `Build Beyond ${suffix}`;
  try {
    expect((await request.get("/api/v1/admin/leads")).status()).toBe(401);
    expect((await request.get("/api/v1/admin/site-revisions")).status()).toBe(401);
    expect((await request.post("/api/v1/leads", { headers: { Origin: "https://other.example.test" }, data: {} })).status()).toBe(403);
    expect((await request.post("/api/v1/assistant", { headers: { Origin: "https://other.example.test" }, data: {} })).status()).toBe(403);
    expect((await guest.goto(`${origin}/assistant?from=/projects/hidden-example`))?.status()).toBe(200);
    await expect(guest.getByRole("heading", { name: "Let's Build Your Next Project." })).toBeVisible();
    await expect(guest.getByText("页面上下文", { exact: false })).toHaveCount(0);
    await expect(guest.getByLabel("顾问模式")).toBeDisabled();
    expect(await guest.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    await guest.goto(`${origin}/contact`);
    await guest.getByLabel("企业名称").fill(organization);
    await guest.getByLabel("联系人").fill("验收联系人");
    await guest.getByLabel("邮箱或电话").fill("test@example.test");
    await guest.getByLabel("需求描述").fill("希望工作室制作一条用于新品发布会的商业广告短片。");
    await guest.getByRole("button", { name: "使用 AI 整理摘要" }).click();
    await expect(guest.getByRole("form", { name: "商务需求" }).getByRole("alert")).toContainText("项目需求分析范式尚未公开发布");
    await guest.getByRole("checkbox", { name: /我确认提交上述信息/ }).check();
    await guest.getByRole("button", { name: "确认并提交需求" }).click();
    await expect(guest.getByRole("status")).toContainText("已收到您的商务需求");

    await page.goto("/admin/login");
    await page.getByLabel("用户名").fill(username);
    await page.getByLabel("密码").fill(password);
    await page.getByRole("button", { name: "登录后台" }).click();
    await expect(page).toHaveURL(/\/admin$/);
    await page.goto("/admin/leads");
    const lead = page.getByRole("row").filter({ hasText: organization });
    await expect(lead).toContainText("test@example.test");
    await lead.getByRole("combobox").selectOption("in_progress");
    await expect(lead.getByRole("combobox")).toHaveValue("in_progress");
    await page.reload();
    await expect(lead.getByRole("combobox")).toHaveValue("in_progress");

    await page.goto("/admin/ai-profiles");
    await page.getByRole("button", { name: "新建范式" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("中文名称").fill("企业流程顾问验收");
    await dialog.getByLabel("范式标识").fill(`consultant-${suffix}`);
    await dialog.getByLabel("系统提示词").fill("验收提示词，依据授权的企业资料回答。");
    await dialog.getByLabel("关联模型").selectOption({ label: "phase14-browser-model" });
    await dialog.getByLabel("发布后在访客顾问显示此范式").check();
    await dialog.getByRole("button", { name: "保存草稿" }).click();
    await expect(page.getByText("草稿已保存。")).toBeVisible();
    await page.getByRole("region", { name: "范式版本记录" }).getByRole("button", { name: "发布", exact: true }).click();
    await dialog.getByRole("button", { name: "确认发布" }).click();
    await expect(dialog).toHaveCount(0);
    const advisor = await guest.goto(`${origin}/assistant`);
    await expect(guest.getByLabel("顾问模式").locator("option")).toHaveText("企业流程顾问验收");
    expect(await advisor?.text()).not.toContain("验收提示词");
    await guest.screenshot({ path: "artifacts/studio-phase14/assistant-mobile.png" });

    const advisorSession = randomUUID();
    const requests: { sessionId?: string; regenerate: boolean }[] = [];
    await guest.route("**/api/v1/assistant", async (route) => {
      requests.push(route.request().postDataJSON());
      const events = [
        ["meta", { requestId: randomUUID(), sessionId: advisorSession }],
        ["delta", { text: "## 评审流程\n\n```txt\n审核分镜\n```" }],
        ["citations", [{ title: "公开说明", fileName: "workflow.txt", excerpt: "审核分镜", page: null }]],
        ["cases", [{ title: "商业案例", href: "/projects/published-case" }]],
        ["done", {}],
      ];
      await route.fulfill({ status: 200, contentType: "text/event-stream",
        body: events.map(([event, data]) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`).join("") });
    });
    await guest.getByLabel("您的问题").fill("项目如何进行分镜评审？");
    await guest.getByRole("button", { name: "发送问题" }).click();
    await expect(guest.getByRole("heading", { name: "评审流程" })).toBeVisible();
    await expect(guest.getByRole("button", { name: "复制代码" })).toBeVisible();
    await guest.getByText("知识来源", { exact: true }).click();
    await expect(guest.getByText(/workflow.txt/)).toBeVisible();
    await expect(guest.getByRole("link", { name: /商业案例/ })).toHaveAttribute("href", "/projects/published-case");
    await guest.getByRole("button", { name: "重新生成" }).click();
    await expect(guest.getByRole("heading", { name: "评审流程" })).toHaveCount(1);
    expect(requests[1]).toMatchObject({ regenerate: true, sessionId: advisorSession });
    await guest.getByRole("button", { name: "新建会话" }).click();
    await expect(guest.getByRole("heading", { name: "评审流程" })).toHaveCount(0);

    await page.goto("/admin/assets");
    const image = readFileSync("public/studio/travertine-motion.webp");
    const names = [`logo-${suffix}.webp`, `hero-${suffix}.webp`];
    const fileChooser = page.getByLabel("选择待上传素材");
    await expect(fileChooser).toBeEnabled();
    await fileChooser.setInputFiles(names.map((name) => ({ name, mimeType: "image/webp", buffer: image })));
    await expect(page.getByRole("list", { name: "上传队列" })).toContainText(names[1]);
    await page.getByRole("button", { name: "开始上传" }).click();
    await expect(page.getByRole("row").filter({ hasText: names[1] })).toBeVisible();
    const assetsResponse = await page.request.get(`/api/v1/admin/assets?q=${suffix}`);
    const { data: { rows } } = await assetsResponse.json() as { data: { rows: AssetRow[] } };
    const [logo, hero] = names.map((name) => rows.find((row) => row.fileName === name)!);
    for (const item of [logo, hero]) {
      expect((await page.request.patch(`/api/v1/admin/assets/${item.id}`, {
        headers: { Origin: origin }, data: { name: item.name, category: null, tags: [], visibility: "public" },
      })).status()).toBe(200);
    }
    await page.goto("/admin/settings");
    await page.getByLabel("首页大标题（每行一段）").fill(title);
    await page.getByLabel("选择企业 Logo").selectOption({ label: `${names[0]} · 公开` });
    await page.getByLabel("选择首页主视觉").selectOption({ label: `${names[1]} · 公开` });
    await page.getByRole("button", { name: "保存网站草稿" }).click();
    const preview = await page.getByRole("link", { name: "预览草稿" }).getAttribute("href");
    expect(preview).toBeTruthy();
    await guest.goto(`${origin}${preview}`);
    await expect(guest).toHaveURL(/\/admin\/login/);
    await guest.goto(`${origin}/`);
    await expect(guest.locator("h1")).not.toContainText(title);
    const previewPage = await page.context().newPage();
    await previewPage.goto(preview!);
    await expect(previewPage.locator("h1")).toContainText(title);
    await previewPage.close();
    await page.getByRole("button", { name: "发布网站设置" }).click();
    await expect(page.getByRole("status").filter({ hasText: "网站设置已发布" })).toBeVisible();
    await guest.goto(`${origin}/`);
    await expect(guest.locator("h1")).toContainText(title);
    await expect(guest.locator("header").locator(`img[src="/api/v1/assets/${logo.id}"]`)).toBeVisible();
    const visual = guest.getByRole("img", { name: "工作室首页主视觉" });
    await expect(visual).toHaveAttribute("src", `/api/v1/assets/${hero.id}`);
    await expect.poll(() => visual.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: "artifacts/studio-phase14/site-settings.png" });
    const restoreButtons = page.getByRole("button", { name: /^恢复版本 / });
    await expect(restoreButtons).toHaveCount(2);
    page.once("dialog", (confirm) => void confirm.accept());
    await restoreButtons.last().click();
    await expect(page.getByRole("status").filter({ hasText: "网站配置已恢复" })).toBeVisible();
    await guest.reload();
    await expect(guest.locator("h1")).not.toContainText(title);
  } finally {
    await guest.close();
  }
});
