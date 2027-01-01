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

  // An LED behind a potentiometer, set to its highest resistance: still an error, because it can be turned down.
  const part = (ref: string, type: string, extra: object) => ({ ref, board: "main", sheet: "1", type, evidence: "USER", ...extra });
  const net = (name: string, ...pins: string[]) => ({ name, board: "main", pins, evidence: "USER" });
  await box.fill(JSON.stringify({ meta: { title: "LED dimmer", rev: "A" }, boards: [{ id: "main", sheets: ["1"] }],
    parts: [part("V1", "vsource", { value: "9 V" }), part("RV1", "potentiometer", { value: "10k", position: 1 }), part("D1", "led", { value: "red", model: "generic" })],
    nets: [net("A", "V1.p", "RV1.1"), net("X", "RV1.2", "D1.A"), net("GND", "V1.n", "D1.K")],
    no_connect: ["RV1.3"] }));
  await page.locator("#run").click();
  await expect(checks).toContainText("D1 has no current limit", { timeout: 60000 });
  await expect(checks).toContainText("With RV1 turned to zero resistance");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  // A connector whose "mate" is a description: one message, and it says what to do.
  await box.fill((await box.inputValue()).replace('"parts":[', '"parts":[{"ref":"J1","board":"main","sheet":"1","type":"connector","pin_count":1,"mate":"solder pads","evidence":"USER"},').replace('"V1.p"', '"V1.p","J1.1"'));
  await page.locator("#run").click();
  await expect(page.locator("#findings li")).toHaveCount(1);
  await expect(page.locator("#findings")).toContainText("mate must be the ref of another connector, such as J2");
  await expect(page.locator("#findings")).toContainText("remove it if nothing plugs in");
  expect(errors).toEqual([]);
  console.log(`::notice title=Rating checks at 390 px::${page.url()} passed: good divider clean; tiny rating gives ERROR with calculation and fix; tap zooms to R1; LED behind a potentiometer is an error; a bad mate gives one clear message`);
});
