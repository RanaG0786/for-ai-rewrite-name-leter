import { expect, test } from "@playwright/test";

// One test for both widths: a single-process browser (CHROME_PATH) closes after its first test.
test("page works at 1300 px and 390 px", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  for (const width of [1300, 390]) {
    await page.setViewportSize({ width, height: 700 });
    await page.goto("/");
    await expect(page.locator("#spice")).toContainText("v(out) = 6", { timeout: 60000 });
    await expect(page.locator("#elk")).toContainText("OK:");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  }
  expect(errors).toEqual([]);
});
