import { expect, test } from "@playwright/test";

test("the drawing engine can be chosen, at 390 px and 1300 px", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  for (const width of [390, 1300]) {
    await page.setViewportSize({ width, height: 700 });
    await page.goto("./");
    await page.getByRole("button", { name: "ne555" }).click();
    await page.locator("#run").click();
    await expect(page.getByAltText("Schematic")).toBeVisible({ timeout: 60000 });
    for (const [id, name] of [["netlistdraw", "NetlistDraw"], ["netlistsvg", "netlistsvg"]] as const) {
      await page.locator("#engine").selectOption(id);
      const picture = page.getByAltText(`${name} drawing`);
      await expect.poll(() => picture.evaluate((i: HTMLImageElement) => i.naturalWidth), { timeout: 30000 }).toBeGreaterThan(0);
      await expect(page.locator("#other .error")).toHaveCount(0);
      await page.locator("#other").screenshot({ path: `test-results/engine-${id}-${width}.png` });
    }
    // The choice stays when the circuit is drawn again, and Ours comes back unchanged.
    await page.locator("#run").click();
    await expect(page.locator("#engine")).toHaveValue("netlistsvg", { timeout: 60000 });
    await page.locator("#engine").selectOption("ours");
    await expect(page.getByAltText("Schematic")).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  expect(errors).toEqual([]);
});
