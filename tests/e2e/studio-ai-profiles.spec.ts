import { expect, test } from "@playwright/test";

const api = "/api/v1/admin/ai-profiles";
test.setTimeout(60_000);

test("manages initial modes, creates and copies drafts, and rejects unconfigured publication and previews", async ({ request, page }) => {
  expect((await request.get(api)).status()).toBe(401);
  const { STUDIO_E2E_ADMIN_USERNAME: username, STUDIO_E2E_ADMIN_PASSWORD: password } = process.env;
  if (!username || !password) throw new Error("Temporary admin credentials required");
  await page.goto("/admin/login");
  await page.getByLabel("用户名").fill(username);
  await page.getByLabel("密码").fill(password);
  await page.getByRole("button", { name: "登录后台" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/ai-profiles");
  await expect(page.getByRole("table", { name: "企业 AI 模式" }).getByRole("row")).toHaveCount(7);

  await page.getByRole("button", { name: "新建范式" }).click();
  let dialog = page.getByRole("dialog");
  await dialog.getByLabel("中文名称").fill("商务流程说明");
  await dialog.getByLabel("英文名称").fill("Business Process");
  await dialog.getByLabel("范式标识").fill("business-process-check");
  await dialog.getByLabel("系统提示词").fill("依据授权企业资料，用简洁要点回答。");
  await dialog.getByLabel("回答结构").fill("概要、预计需要的信息");
  await dialog.getByRole("button", { name: "添加问答示例" }).click();
  await dialog.getByLabel("示例 1 · 问题").fill("如何开展合作？");
  await dialog.getByLabel("示例 1 · 答复").fill("请提供目标与交付要求。");
  await dialog.getByRole("button", { name: "保存草稿" }).click();
  await expect(page.getByText("草稿已保存。")).toBeVisible();
  const section = page.getByRole("region", { name: "范式版本记录" });
  await expect(section.getByText("v1 · 商务流程说明")).toBeVisible();
  await section.getByRole("button", { name: "发布", exact: true }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "确认发布" }).click();
  await expect(dialog.getByRole("alert")).toContainText("请先选择");
  await page.keyboard.press("Escape");

  await section.getByRole("button", { name: "加入试答" }).click();
  await section.getByRole("button", { name: "复制", exact: true }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("新范式名称").fill("方案对比草稿");
  await dialog.getByLabel("新范式标识").fill("proposal-comparison-check");
  await dialog.getByRole("button", { name: "复制为草稿" }).click();
  await expect(section.getByText("v1 · 方案对比草稿")).toBeVisible();
  await section.getByRole("button", { name: "加入试答" }).click();
  await page.getByLabel("试答问题").fill("如何开展合作？");
  await page.getByRole("button", { name: "开始试答" }).click();
  await expect(page.getByRole("region", { name: "试答对比" }).getByRole("alert")).toHaveCount(2);
  await expect(page.getByText("请先选择聊天模型并保存范式。")).toHaveCount(2);
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: "artifacts/studio-ai-profiles/workspace.png", fullPage: true });
});
