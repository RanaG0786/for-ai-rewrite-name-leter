import { expect, test } from "@playwright/test";

test.use({ hasTouch: true, viewport: { width: 390, height: 740 } });

// One test: a single-process browser (CHROME_PATH) closes after its first test.
test("at phone width: a tiny resistor rating is reported with its calculation and fix, and tapping zooms to it", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("./");
  await page.getByRole("button", { name: "divider" }).click();
  const box = page.getByLabel("Circuit file"), checks = page.locator("#checks");
  await page.locator("#run").click();
  await expect(checks).toContainText("0 errors, 0 warnings, 0 cannot be checked", { timeout: 60000 });

  await box.fill((await box.inputValue()).replace('"power_W": 0.25', '"power_W": 0.005'));
  await page.locator("#run").click();
  await expect(checks).toContainText("1 error, 0 warnings", { timeout: 60000 });
  const line = checks.getByRole("button").filter({ hasText: "R1" });
  await expect(line).toContainText("ERROR");
  await expect(line).toContainText("3 V × 3 V / 1 kΩ = 9 mW");
  await expect(line).toContainText("at least 15 mW");
  await expect(checks).toContainText("Only steady DC is checked");
  await line.click();
  await expect(page.locator("#picked")).toContainText("R1 · resistor");
  await expect(page.locator(".drawing")).toBeInViewport();
  await page.screenshot({ path: "test-results/checks-zoom.png" });
  await checks.scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results/checks-list.png" });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  expect(errors).toEqual([]);
  console.log(`::notice title=Rating checks at 390 px::${page.url()} passed: good divider clean; tiny rating gives ERROR with calculation and fix; tap zooms to R1`);
});
