import { expect, test } from "@playwright/test";

// One test for both widths: a single-process browser (CHROME_PATH) closes after its first test.
test("examples can be checked, drawn and simulated at 1300 px and 390 px", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  for (const width of [1300, 390]) {
    await page.setViewportSize({ width, height: 700 });
    await page.goto("/");
    await page.getByRole("button", { name: "divider" }).click();
    await page.locator("#run").click();
    await expect(page.locator("#voltages")).toContainText("main/OUT: 6 V (DC", { timeout: 60000 });
    await expect(page.locator("#goals")).toContainText("PASS");
    await expect(page.getByAltText("Schematic")).toBeVisible();
    await expect.poll(() => page.getByAltText("Schematic").evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
    const shown = () => page.getByAltText("Schematic").evaluate((i: HTMLImageElement) => [i.clientWidth, i.naturalWidth]);
    await page.getByRole("button", { name: "Full size" }).click();
    await expect.poll(async () => { const [now, full] = await shown(); return Math.abs(now! - full!); }).toBeLessThanOrEqual(1);
    await page.getByRole("button", { name: "Fit" }).click();
    const download = page.waitForEvent("download");
    await page.getByText("Download manual").click();
    expect((await download).suggestedFilename()).toBe("manual.html");
    await page.getByRole("button", { name: "lowpass" }).click();
    await page.locator("#run").click();
    await expect(page.locator("#goals")).toContainText("PASS: OUT wanted 1591.5 Hz");
    await page.getByRole("textbox").fill('{"meta": 1}');
    await page.locator("#run").click();
    await expect(page.locator("#findings")).toContainText("must be an object");
    await page.getByRole("button", { name: "divider" }).click();
    await page.locator("#run").click();
    await expect(page.locator("#voltages")).toBeVisible();
    await page.screenshot({ path: `test-results/app-${width}.png`, fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  }
  expect(errors).toEqual([]);
});
