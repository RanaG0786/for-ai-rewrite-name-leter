import { expect, test } from "@playwright/test";

// One test for both widths: a single-process browser (CHROME_PATH) closes after its first test.
test("examples can be checked, drawn and simulated at 1300 px and 390 px", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  for (const width of [1300, 390]) {
    await page.setViewportSize({ width, height: 700 });
    await page.goto("./");
    await page.getByRole("button", { name: "divider" }).click();
    await page.locator("#run").click();
    await expect(page.locator("#voltages")).toContainText("main/OUT: 6 V (DC", { timeout: 60000 });
    await expect(page.locator("#goals")).toContainText("PASS");
    await expect(page.getByAltText("Schematic")).toBeVisible();
    await expect.poll(() => page.getByAltText("Schematic").evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
    const shown = () => page.getByAltText("Schematic").evaluate((i: HTMLImageElement) => [i.clientWidth, i.naturalWidth, i.parentElement!.clientWidth]);
    await page.getByRole("button", { name: "Full size" }).click();
    await expect.poll(async () => { const [now, full] = await shown(); return Math.abs(now! - full!); }).toBeLessThanOrEqual(1);
    await page.getByRole("button", { name: "Fit", exact: true }).click();
    await expect.poll(async () => { const [now, , room] = await shown(); return now! - room!; }).toBeLessThanOrEqual(1);
    const download = page.waitForEvent("download");
    await page.getByText("Download manual").click();
    expect((await download).suggestedFilename()).toBe("manual.html");
    await page.getByRole("button", { name: "lowpass" }).click();
    await page.locator("#run").click();
    await expect(page.locator("#goals")).toContainText("PASS: OUT corner wanted 1591.5 Hz");
    await page.getByRole("button", { name: "amplifier" }).click();
    await page.locator("#run").click();
    await expect(page.locator("#goals")).toContainText("PASS: EMIT");
    await expect(page.locator("#results")).toContainText("Textbook (generic) models were used for Q1");
    // The lettering starts readable on any screen, and full screen gives the drawing the whole window.
    await expect.poll(() => page.getByAltText("Schematic").evaluate((i: HTMLImageElement) => i.clientWidth / i.naturalWidth)).toBeGreaterThanOrEqual(0.79);
    await page.screenshot({ path: `test-results/amplifier-${width}.png`, fullPage: true });
    await page.getByRole("button", { name: "Full screen" }).click();
    await page.screenshot({ path: `test-results/amplifier-full-${width}.png` });
    await page.getByRole("button", { name: "Close" }).click();
    for (const [name, result] of [["opamp-gain", "PASS: OUT"], ["tone-control", "main/OUT"]] as const) {
      await page.getByRole("button", { name }).click();
      await page.locator("#run").click();
      await expect(page.locator("#results")).toContainText(result, { timeout: 60000 });
      await expect.poll(() => page.getByAltText("Schematic").evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
      await page.screenshot({ path: `test-results/${name}-${width}.png`, fullPage: true });
    }
    await page.getByText("Describe a circuit in your own words").click();
    await page.getByLabel("Your description").fill("an LED lamp on a 9 V battery");
    await page.getByRole("button", { name: "Copy prompt for a chatbot" }).click();
    await expect(page.getByRole("status").or(page.getByLabel("Text to copy"))).toBeVisible();
    await page.getByLabel("Circuit file").fill('{"meta": 1}');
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
