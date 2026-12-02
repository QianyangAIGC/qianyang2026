import { expect, test } from "@playwright/test";

for (const [name, width, height] of [["desktop", 1440, 1000], ["tablet", 768, 1024], ["mobile", 360, 800]] as const) {
  test(`design system renders at ${name} width`, async ({ page }) => {
    const browserErrors: string[] = [];
    page.on("pageerror", (error) => browserErrors.push(error.message));
    page.on("console", (message) => { if (message.type() === "error") browserErrors.push(message.text()); });
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const response = await page.goto("/design-system");
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { name: "色彩与排版" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Form");
    await page.evaluate(() => document.fonts.ready);
    const metrics = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth > window.innerWidth,
      animation: getComputedStyle(document.querySelector("main > div")!).animationName,
      parallax: getComputedStyle(document.querySelector('[class*="parallax"] > div')!).transform,
    }));
    expect(metrics).toEqual({ overflow: false, animation: "none", parallax: "none" });
    const images = page.locator("main img");
    for (const image of await images.all()) {
      await image.scrollIntoViewIfNeeded();
      await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth > 0)).toBe(true);
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(browserErrors).toEqual([]);
    await page.screenshot({ path: `artifacts/design-system/${name}.png`, fullPage: true, animations: "disabled", style: "nextjs-portal { display: none; }" });
  });
}

test("design system filtering, reset, and keyboard dialog focus", async ({ page }) => {
  await page.goto("/design-system");
  await page.getByRole("button", { name: "材质", exact: true }).click();
  await expect(page.getByRole("button", { name: "材质", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("link", { name: /石材肌理/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /完整雕塑/ })).toHaveCount(0);
  await page.getByRole("searchbox").fill("不存在");
  await expect(page.getByText("没有匹配的示例")).toBeVisible();
  await page.getByRole("button", { name: "清除筛选" }).click();
  await expect(page.getByRole("link", { name: /完整雕塑/ })).toBeVisible();
  for (const label of ["打开弹窗", "图标按钮弹窗"]) {
    const trigger = page.getByRole("button", { name: label });
    await trigger.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(dialog.getByRole("button", { name: "关闭弹窗" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
  }
  await expect(page.getByLabel("联系邮箱")).toHaveAttribute("aria-invalid", "true");
  await page.getByRole("link", { name: /3D 实验/ }).click();
  await expect(page.getByRole("heading", { name: "最小 GLB 加载" })).toBeVisible();
});
