import { expect, test } from "@playwright/test";

const headers = { Origin: new URL(process.env.STUDIO_VERIFY_BASE_URL ?? "http://127.0.0.1:3000").origin };
const config = "/api/v1/admin/api-providers";
const chat = "/api/v1/ai/chat";
const liveModel = process.env.STUDIO_E2E_REAL_AI_MODEL;
test.use({ actionTimeout: 8000 });

test("checks the gateway's independent authorization and configuration failure", async ({ page, request }) => {
  test.skip(!!liveModel, "Use the isolated unconfigured environment for this case.");
  expect((await request.get(config)).status()).toBe(401);
  expect((await request.post(chat, { headers, data: { message: "unauthenticated" } })).status()).toBe(401);
  const { STUDIO_E2E_ADMIN_USERNAME: username, STUDIO_E2E_ADMIN_PASSWORD: password } = process.env;
  if (!username || !password) throw new Error("Temporary admin credentials required");
  await page.goto("/admin/login");
  await page.getByLabel("用户名").fill(username);
  await page.getByLabel("密码").fill(password);
  await page.getByRole("button", { name: "登录后台" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await page.getByRole("link", { name: "API 配置", exact: true }).click();
  await expect(page.getByRole("heading", { name: "网关问答验证" })).toBeVisible();
  const missing = await page.request.post(chat, { headers, data: { message: "missing default" } });
  expect(missing.status()).toBe(503);
  expect((await missing.json()).error.code).toBe("AI_NOT_CONFIGURED");
  const form = page.getByRole("dialog");
  const quick = page.getByRole("region", { name: "快速连接测试" });
  const template = page.getByLabel("供应商预设");
  for (const [host, key, model] of [
    ["generativelanguage.googleapis.com", "GEMINI", "gemini-4-hydrogen"],
    ["dashscope.aliyuncs.com", "QWEN", "qwen-plus"],
    ["api.mistral.ai", "MISTRAL", "mistral-small-latest"],
  ]) {
    await template.selectOption(host);
    await expect(quick.getByLabel("API Key", { exact: true })).toBeVisible();
    await expect(quick.getByRole("combobox", { name: "模型", exact: true })).toHaveValue(model);
    await expect(quick.getByLabel("API Key 环境变量名")).toHaveValue("STUDIO_AI_KEY_" + key);
    await expect(quick.getByLabel("Base URL")).toBeHidden();
    await quick.getByRole("combobox", { name: "模型", exact: true }).selectOption("");
    await quick.getByRole("textbox", { name: /Model ID/ }).fill("custom-model");
    await quick.getByRole("button", { name: "执行连接测试" }).click();
    await expect(quick.getByRole("alert")).toContainText("缺少此供应商的 API Key");
  }
  await template.selectOption("api.deepseek.com");
  await expect(quick.getByRole("combobox", { name: "模型", exact: true })).toHaveValue("deepseek-flash");
  await expect(quick.getByLabel("API Endpoint")).toHaveValue("/chat/completions");
  await expect(quick.getByLabel("Base URL")).toHaveValue("https://api.deepseek.com");
  await expect(quick.getByLabel("API Key 环境变量名")).toHaveValue("STUDIO_AI_KEY_DEEPSEEK");
  await quick.getByRole("button", { name: "执行连接测试" }).click();
  await expect(quick.getByRole("alert")).toContainText("缺少此供应商的 API Key");
  await expect(quick.getByRole("button", { name: "保存配置" })).toBeDisabled();
  await template.selectOption("");
  await page.getByRole("button", { name: "新增供应商" }).click();
  await form.getByLabel("接口协议", { exact: true }).selectOption("coze_bot");
  await expect(form.getByLabel("Bot ID")).toBeVisible();
  await expect(form.getByLabel("Workflow ID")).toHaveCount(0);
  await form.getByLabel("接口协议", { exact: true }).selectOption("coze_workflow");
  await expect(form.getByLabel("Workflow ID")).toBeVisible();
  await form.getByLabel("接口协议", { exact: true }).selectOption("openai_compatible");
  await form.getByLabel("服务商名称").fill("真实连接待配置");
  await form.getByRole("textbox", { name: /Model ID/ }).fill("test-model");
  const alias = form.getByLabel("API Key 环境变量名");
  await alias.fill("STUDIO_AI_KEY_UNCONFIGURED_E2E");
  await form.getByLabel("Base URL").fill("https://127.0.0.1");
  await form.getByRole("button", { name: "执行连接测试" }).click();
  await expect(form.getByRole("alert")).toContainText("与密钥域名绑定不匹配");
  await form.getByLabel("Base URL").fill("https://api.openai.com");
  await alias.fill("STUDIO_AI_KEY_OPENAI");
  await form.getByRole("button", { name: "执行连接测试" }).click();
  await expect(form.getByRole("alert")).toContainText("缺少此供应商的 API Key");
  await expect(form.getByRole("button", { name: "保存配置" })).toBeDisabled();
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.screenshot({ path: "artifacts/studio-ai-gateway/provider-config.png", fullPage: true });
});

test("configures OpenAI in the admin and receives a real SSE answer", async ({ page }) => {
  test.skip(!liveModel, "A real supplier model must be explicitly configured for this acceptance test.");
  const { STUDIO_E2E_ADMIN_USERNAME: username, STUDIO_E2E_ADMIN_PASSWORD: password } = process.env;
  if (!username || !password || !liveModel) throw new Error("Temporary admin and authorized model required");
  await page.goto("/admin/login");
  await page.getByLabel("用户名").fill(username);
  await page.getByLabel("密码").fill(password);
  await page.getByRole("button", { name: "登录后台" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/api-providers");
  await page.getByLabel("供应商预设").selectOption("");
  await page.getByRole("button", { name: "新增供应商" }).click();
  const form = page.getByRole("dialog");
  await form.getByLabel("服务商名称").fill("OpenAI 生产协议验收");
  await form.getByRole("textbox", { name: /Model ID/ }).fill(liveModel);
  await form.getByLabel("Max Tokens", { exact: true }).fill("128");
  await form.getByLabel("每日额度（次数）").fill("3");
  await form.getByRole("button", { name: "执行连接测试" }).click();
  await expect(form.getByRole("status")).toContainText("连接测试通过", { timeout: 35_000 });
  await form.getByRole("button", { name: "保存配置" }).click();
  const row = page.getByRole("row").filter({ hasText: liveModel });
  for (const action of ["启用", "设为默认"]) {
    await row.getByRole("button", { name: action, exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "确认", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  const response = await page.request.post(chat, { headers, data: { message: "请用一句话说明商业广告中的分镜作用。" } });
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("text/event-stream");
  const events = await response.text();
  expect(events).toContain("event: delta");
  expect(events).toContain("event: done");
  expect(events).not.toContain("event: error");
});
